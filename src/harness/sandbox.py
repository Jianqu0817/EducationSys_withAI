"""Approval-bound workspace inspection and deterministic, non-executing Python checks."""

from __future__ import annotations

import ast
import keyword
import math
import operator
import os
import secrets
import stat
import subprocess
import sys
from contextlib import ExitStack, contextmanager
from dataclasses import dataclass
from itertools import islice
from pathlib import Path, PureWindowsPath
from threading import Lock
from time import monotonic
from typing import Annotated, Iterator, Literal

_HELPER_FLAG = "--workspace-sandbox-helper"
_COMMANDS = ("pwd", "ls")


def _helper_write(text: str, *, error: bool = False) -> None:
    data = text.encode("utf-8", "backslashreplace")
    stdio = sys.stderr if error else sys.stdout
    if stdio is not None:
        stdio.buffer.write(data)
    elif os.name == "nt":
        # A windowed PyInstaller child may omit Python stdio even with the parent's pipes.
        import ctypes
        import msvcrt
        from ctypes import wintypes

        std_handle = ctypes.WinDLL("kernel32").GetStdHandle
        std_handle.argtypes = [wintypes.DWORD]
        std_handle.restype = wintypes.HANDLE
        handle = std_handle(-12 if error else -11)
        if handle and handle != ctypes.c_void_p(-1).value:
            with os.fdopen(msvcrt.open_osfhandle(handle, os.O_WRONLY | os.O_BINARY), "wb") as stream:
                stream.write(data)


def run_workspace_helper(args: list[str]) -> int:
    """Execute exactly one of the fixed inspection operations in the isolated child."""
    if len(args) != 3 or args[0] != _HELPER_FLAG or args[1] not in _COMMANDS:
        return 2
    _, command, raw_target = args
    if command == "pwd":
        _helper_write(raw_target + "\n")
        return 0
    try:
        target = raw_target if os.name == "nt" else int(raw_target)
        with os.scandir(target) as entries:
            names = [entry.name for entry in islice(entries, 65)]
    except (OSError, ValueError):
        _helper_write("无法列出此目录。\n", error=True)
        return 1
    visible = [name if name.isprintable() else name.encode("unicode_escape").decode()
               for name in sorted(names[:64], key=str.casefold)]
    if len(names) > 64:
        visible.append("…（仅显示 64 项）")
    _helper_write("".join(f"{name}\n" for name in visible))
    return 0


if __name__ == "__main__":
    # The interpreter child uses -I -S and only the standard-library entry point above.
    raise SystemExit(run_workspace_helper(sys.argv[1:]))


from pydantic import BaseModel, ConfigDict, Field, StrictBool, StrictFloat, StrictInt, StrictStr, model_validator


_APPROVAL_TTL = 120
_COMMAND_TIMEOUT = 30
_OUTPUT_LIMIT = 8192
_MAX_CODE = 4096


def _trim_output(output: str) -> str:
    if len(output) <= _OUTPUT_LIMIT:
        return output
    # Never turn a clipped filename prefix into an apparent complete listing entry.
    return output[:_OUTPUT_LIMIT].rpartition("\n")[0] + "\n…（输出已截断）\n"


class SandboxPermissionError(ValueError):
    """No workspace permission or no matching, live approval."""


def _directory_identity(info: os.stat_result) -> tuple[int, int]:
    return info.st_dev, info.st_ino


@contextmanager
def _directory_chain(path: Path) -> Iterator[tuple[dict[Path, tuple[int, int]], int | None]]:
    """Walk and pin each component without following links, including Windows junctions."""
    parts = (*reversed(path.parents), path)
    identities: dict[Path, tuple[int, int]] = {}
    with ExitStack() as stack:
        if os.name == "nt":
            # Hold read-share-only handles while inspecting: no parent can be renamed or
            # replaced by a reparse point between authorization and the child process.
            import ctypes
            from ctypes import wintypes

            kernel = ctypes.WinDLL("kernel32", use_last_error=True)
            open_directory = kernel.CreateFileW
            open_directory.argtypes = [
                wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD, ctypes.c_void_p,
                wintypes.DWORD, wintypes.DWORD, wintypes.HANDLE,
            ]
            open_directory.restype = wintypes.HANDLE
            close_directory = kernel.CloseHandle
            close_directory.argtypes = [wintypes.HANDLE]
            drive_type = kernel.GetDriveTypeW
            drive_type.argtypes = [wintypes.LPCWSTR]
            if drive_type(path.anchor) not in (2, 3, 5, 6):
                raise ValueError("请选择本机磁盘上的目录，不能使用网络驱动器。")
            for part in parts:
                # FILE_SHARE_READ, OPEN_EXISTING, BACKUP_SEMANTICS | OPEN_REPARSE_POINT.
                handle = open_directory(str(part), 0, 1, None, 3, 0x02200000, None)
                if handle == ctypes.c_void_p(-1).value:
                    raise ctypes.WinError(ctypes.get_last_error())
                stack.callback(close_directory, handle)
                info = part.lstat()
                if not stat.S_ISDIR(info.st_mode) or info.st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT:
                    raise ValueError("课程目录不能经过符号链接、挂载点或目录联接。")
                identities[part] = _directory_identity(info)
            yield identities, None
        else:
            descriptor = None
            for part in parts:
                name = part.name if descriptor is not None else part.anchor
                descriptor = os.open(name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=descriptor)
                stack.callback(os.close, descriptor)
                identities[part] = _directory_identity(os.fstat(descriptor))
            # The child lists this exact directory, even if its pathname is replaced.
            yield identities, descriptor


def _has_windows_alias(parts: tuple[str, ...]) -> bool:
    if os.name != "nt":
        return False
    return any(
        part.endswith((" ", ".")) or PureWindowsPath(part).is_reserved()
        or any(char in '<>:"|?*' or ord(char) < 32 for char in part)
        for part in parts
    )


@dataclass(frozen=True)
class WorkspaceBinding:
    path: Path
    identity: tuple[int, int]


@dataclass(frozen=True)
class PendingCommand:
    request_id: str
    command: str
    cwd: Path
    identity: tuple[int, int]
    deadline: float


@dataclass(frozen=True)
class CommandReceipt:
    request_id: str
    passed: bool
    deadline: float


class WorkspaceSandbox:
    """One explicit, process-local directory binding and one-shot approvals per session."""

    def __init__(self) -> None:
        self._workspaces: dict[str, WorkspaceBinding] = {}
        self._pending: dict[str, dict[str, PendingCommand]] = {}
        self._receipts: dict[str, dict[str, CommandReceipt]] = {}
        self._lock = Lock()

    def workspace(self, session_id: str) -> str | None:
        with self._lock:
            binding = self._workspaces.get(session_id)
        return str(binding.path) if binding else None

    def is_bound(self, session_id: str) -> bool:
        return self.workspace(session_id) is not None

    def bind(self, session_id: str, workspace_dir: str) -> str:
        path = Path(workspace_dir)
        if (
            not path.is_absolute() or ".." in path.parts or "\0" in workspace_dir
            or workspace_dir.startswith(("//", "\\\\"))
            or (os.name == "nt" and len(path.drive) != 2) or _has_windows_alias(path.parts[1:])
        ):
            raise ValueError("请输入本机目录的完整绝对路径。")
        try:
            with _directory_chain(path) as (identities, _):
                binding = WorkspaceBinding(path, identities[path])
        except OSError as exc:
            raise ValueError("无法打开此本机目录。") from exc
        with self._lock:
            self._workspaces[session_id] = binding
            self._pending.pop(session_id, None)
            self._receipts.pop(session_id, None)
        return str(path)

    def unbind(self, session_id: str) -> None:
        with self._lock:
            self._workspaces.pop(session_id, None)
            self._pending.pop(session_id, None)
            self._receipts.pop(session_id, None)

    def _live_pending(self, session_id: str, now: float) -> dict[str, PendingCommand]:
        pending = {token: item for token, item in self._pending.get(session_id, {}).items() if item.deadline > now}
        if pending:
            self._pending[session_id] = pending
        else:
            self._pending.pop(session_id, None)
        return pending

    @staticmethod
    def _preview(token: str, item: PendingCommand, now: float) -> dict[str, str | int]:
        return {
            "request_id": item.request_id, "approval_token": token, "command": item.command,
            "cwd": str(item.cwd), "risk": "read_only", "expires_in": math.ceil(item.deadline - now),
        }

    def pending(self, session_id: str) -> list[dict[str, str | int]]:
        now = monotonic()
        with self._lock:
            return [self._preview(token, item, now) for token, item in self._live_pending(session_id, now).items()]

    def request_command(self, session_id: str, command: str, cwd: str = ".") -> dict[str, str | int]:
        command = command.strip()
        if command not in _COMMANDS:
            raise ValueError("本机实验只允许 pwd 或 ls，不接受参数或组合命令。")
        relative = Path(cwd)
        with self._lock:
            binding = self._workspaces.get(session_id)
            if not binding:
                raise SandboxPermissionError("请先为本课绑定本机目录。")
            target = binding.path / relative
            if (
                relative.anchor or ".." in relative.parts or "\0" in cwd
                or _has_windows_alias(relative.parts) or not target.is_relative_to(binding.path)
            ):
                raise SandboxPermissionError("工作目录必须位于已绑定目录内，并使用相对路径。")
            try:
                with _directory_chain(target) as (identities, _):
                    if identities[binding.path] != binding.identity:
                        raise SandboxPermissionError("绑定的目录已更换，请重新绑定。")
                    identity = identities[target]
            except (OSError, ValueError) as exc:
                raise SandboxPermissionError("无法在绑定目录内打开此工作目录。") from exc
            now = monotonic()
            pending = self._live_pending(session_id, now)
            if len(pending) >= 4:
                raise ValueError("请先处理已有的本机命令审批。")
            token = secrets.token_urlsafe(32)
            item = PendingCommand(secrets.token_urlsafe(12), command, target, identity, now + _APPROVAL_TTL)
            pending[token] = item
            self._pending[session_id] = pending
            return self._preview(token, item, now)

    def _consume(self, session_id: str, token: str) -> tuple[WorkspaceBinding, PendingCommand]:
        with self._lock:
            binding = self._workspaces.get(session_id)
            pending = self._live_pending(session_id, monotonic())
            item = pending.pop(token, None)
            if not pending:
                self._pending.pop(session_id, None)
            if not binding or item is None:
                raise SandboxPermissionError("命令未获本课审批，或审批已过期、撤销或使用。")
            return binding, item

    def reject_command(self, session_id: str, token: str) -> None:
        self._consume(session_id, token)

    def approve_command(
        self, session_id: str, token: str, prediction: str | None = None,
    ) -> dict[str, str | int | bool | None]:
        prediction = (prediction or "").strip()
        if prediction and (not prediction.isprintable() or "/" in prediction or "\\" in prediction or prediction == "ls"):
            raise ValueError("预测请写一个完整文件名或文件夹名，不含路径。")
        binding, item = self._consume(session_id, token)
        if prediction and item.command != "ls":
            raise ValueError("只有 ls 支持列表项目预测。")
        # The displayed absolute path is bound to the same directory before and after approval.
        try:
            with _directory_chain(item.cwd) as (identities, descriptor):
                if identities[binding.path] != binding.identity or identities[item.cwd] != item.identity:
                    raise SandboxPermissionError("获批的目录已更换，请重新申请。")
                result = self._run(item, descriptor)
        except OSError as exc:
            raise SandboxPermissionError("获批目录已无法访问，命令未执行。") from exc
        receipt_id = None
        if prediction and result["returncode"] == 0:
            now = monotonic()
            with self._lock:
                if self._workspaces.get(session_id) is binding:
                    receipt_id = secrets.token_urlsafe(24)
                    receipts = {
                        code: receipt for code, receipt in self._receipts.get(session_id, {}).items()
                        if receipt.deadline > now
                    }
                    seen = prediction in str(result["stdout"]).splitlines() and prediction not in (
                        "…（仅显示 64 项）", "…（输出已截断）",
                    )
                    receipts[receipt_id] = CommandReceipt(item.request_id, seen, now + _APPROVAL_TTL)
                    self._receipts[session_id] = receipts
        return {**result, "receipt_id": receipt_id}

    def consume_receipt(self, session_id: str, receipt_id: str) -> CommandReceipt:
        with self._lock:
            receipt = self._receipts.get(session_id, {}).pop(receipt_id, None)
        if not receipt or receipt.deadline <= monotonic():
            raise SandboxPermissionError("找不到此命令回执，或回执已过期、使用。")
        return receipt

    @staticmethod
    def _run(item: PendingCommand, descriptor: int | None) -> dict[str, str | int | bool | None]:
        executable = Path(sys.executable)
        args = [str(executable)]
        env = {"SYSTEMROOT": os.environ["SYSTEMROOT"]} if os.name == "nt" else {}
        if getattr(sys, "frozen", False):
            # The one-file bootloader reuses this process's already-extracted embedded Python.
            env.update({key: value for key, value in os.environ.items() if key.startswith("_PYI_")})
        else:
            args.extend(("-I", "-S", str(Path(__file__).resolve())))
        args.extend((_HELPER_FLAG, item.command))
        inherited: tuple[int, ...] = ()
        if item.command == "ls" and descriptor is not None:
            args.append(str(descriptor))
            inherited = (descriptor,)
        else:
            args.append(str(item.cwd))
        try:
            result = subprocess.run(
                args, cwd=executable.resolve().parent, env=env,
                capture_output=True, encoding="utf-8", errors="replace", timeout=_COMMAND_TIMEOUT,
                creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
                **({"pass_fds": inherited} if inherited else {}),
            )
        except subprocess.TimeoutExpired:
            return {"stdout": "", "stderr": "命令运行超过 30 秒，已终止。", "returncode": None, "timed_out": True}
        return {
            "stdout": _trim_output(result.stdout), "stderr": _trim_output(result.stderr),
            "returncode": result.returncode, "timed_out": False,
        }


Scalar = StrictInt | StrictFloat | StrictBool | StrictStr | None
_ALLOWED_NODES = (
    ast.Module, ast.FunctionDef, ast.arguments, ast.arg, ast.Return, ast.If, ast.Assign, ast.Pass,
    ast.Name, ast.Load, ast.Store, ast.Constant, ast.BinOp, ast.UnaryOp, ast.BoolOp, ast.Compare, ast.IfExp,
    ast.Add, ast.Sub, ast.Mult, ast.FloorDiv, ast.Div, ast.Mod, ast.UAdd, ast.USub, ast.Not, ast.And, ast.Or,
    ast.Eq, ast.NotEq, ast.Lt, ast.LtE, ast.Gt, ast.GtE, ast.Is, ast.IsNot,
)
_BINARY_OPS = {
    ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul, ast.FloorDiv: operator.floordiv,
    ast.Div: operator.truediv, ast.Mod: operator.mod,
}
_COMPARE_OPS = {
    ast.Eq: operator.eq, ast.NotEq: operator.ne, ast.Lt: operator.lt, ast.LtE: operator.le,
    ast.Gt: operator.gt, ast.GtE: operator.ge, ast.Is: operator.is_, ast.IsNot: operator.is_not,
}


class UnsupportedExercise(ValueError):
    """The automatic checker accepts a small, deterministic subset of Python."""


def _bounded(value: Scalar) -> Scalar:
    if value is None or type(value) is bool:
        return value
    if type(value) in (int, float) and abs(value) <= 10**12:
        return value
    if type(value) is str and len(value) <= 120:
        return value
    raise UnsupportedExercise("只支持有限大小的数字、布尔值、短字符串和 None。")


def _number(value: Scalar) -> int | float:
    if type(value) not in (int, float, bool):
        raise UnsupportedExercise("算术只支持数字。")
    return value


def _parse_function(code: str, function_name: str, arity: int) -> ast.FunctionDef:
    try:
        tree = ast.parse(code)
    except (SyntaxError, RecursionError) as exc:
        raise UnsupportedExercise("请先修复 Python 语法错误。") from exc
    if len(tree.body) != 1 or not isinstance(tree.body[0], ast.FunctionDef):
        raise UnsupportedExercise(f"请只提交一个名为 {function_name} 的函数。")
    fn = tree.body[0]
    signature = fn.args
    if (
        fn.name != function_name or fn.decorator_list or signature.defaults or signature.vararg
        or signature.kwonlyargs or signature.kwarg or len(signature.posonlyargs + signature.args) != arity
    ):
        raise UnsupportedExercise(f"请保留函数 {function_name} 的名称和 {arity} 个位置参数。")
    parameters = [param.arg for param in signature.posonlyargs + signature.args]
    if len(set(parameters)) != arity or "__debug__" in parameters:
        raise UnsupportedExercise("函数位置参数名须各不相同，并且不能使用 __debug__。")
    nodes = list(ast.walk(tree))
    if len(nodes) > 200 or any(not isinstance(node, _ALLOWED_NODES) for node in nodes):
        raise UnsupportedExercise("自动核验仅支持纯函数、赋值、条件和基本算术；其他 Python 可在浏览器运行。")
    for node in nodes:
        if isinstance(node, ast.Assign) and (
            len(node.targets) != 1 or not isinstance(node.targets[0], ast.Name) or node.targets[0].id == "__debug__"
        ):
            raise UnsupportedExercise("自动核验只支持给单个局部变量赋值。")
        if isinstance(node, ast.Constant):
            _bounded(node.value)
    return fn


def _read_expr(node: ast.expr, local: dict[str, Scalar]) -> Scalar:
    if isinstance(node, ast.Constant):
        return node.value
    if isinstance(node, ast.Name):
        return local[node.id]
    if isinstance(node, ast.BinOp):
        left = _number(_read_expr(node.left, local))
        right = _number(_read_expr(node.right, local))
        return _bounded(_BINARY_OPS[type(node.op)](left, right))
    if isinstance(node, ast.UnaryOp):
        value = _read_expr(node.operand, local)
        if isinstance(node.op, ast.Not):
            return not value
        number = _number(value)
        return -number if isinstance(node.op, ast.USub) else +number
    if isinstance(node, ast.Compare):
        left = _read_expr(node.left, local)
        for op, expr in zip(node.ops, node.comparators):
            right = _read_expr(expr, local)
            if isinstance(op, (ast.Is, ast.IsNot)) and right is not None and type(right) is not bool:
                raise UnsupportedExercise("is / is not 只可与 None 或布尔值比较。")
            if not _COMPARE_OPS[type(op)](left, right):
                return False
            left = right
        return True
    if isinstance(node, ast.BoolOp):
        value = _read_expr(node.values[0], local)
        for expr in node.values[1:]:
            if bool(value) == isinstance(node.op, ast.Or):
                break
            value = _read_expr(expr, local)
        return value
    if isinstance(node, ast.IfExp):
        return _read_expr(node.body if _read_expr(node.test, local) else node.orelse, local)
    raise UnsupportedExercise("此表达式不支持自动核验。")


_NO_RETURN = object()


def _read_statements(body: list[ast.stmt], local: dict[str, Scalar]) -> Scalar | object:
    for statement in body:
        if isinstance(statement, ast.Assign):
            local[statement.targets[0].id] = _read_expr(statement.value, local)
        elif isinstance(statement, ast.Return):
            return _read_expr(statement.value, local) if statement.value is not None else None
        elif isinstance(statement, ast.If):
            branch = statement.body if _read_expr(statement.test, local) else statement.orelse
            value = _read_statements(branch, local)
            if value is not _NO_RETURN:
                return value
    return _NO_RETURN


class SandboxCase(BaseModel):
    model_config = ConfigDict(extra="forbid")

    args: list[Scalar] = Field(max_length=5)
    expected: Scalar


class SandboxResult(BaseModel):
    verified: bool
    evidence_recorded: bool = False
    passed: int
    total: int
    message: str


class SandboxExercise(BaseModel):
    """A teacher-authored, private checker. Persist beside—not inside—the learner board event."""

    model_config = ConfigDict(extra="forbid")

    concept_id: Annotated[str, Field(min_length=1, max_length=100)]
    concept_name: Annotated[str, Field(min_length=1, max_length=100)]
    function_name: Annotated[str, Field(pattern=r"^[A-Za-z_][A-Za-z0-9_]{0,39}$")]
    cases: list[SandboxCase] = Field(min_length=2, max_length=12)
    starter_code: str = Field(max_length=_MAX_CODE)

    @model_validator(mode="after")
    def validate_exercise(self) -> SandboxExercise:
        if keyword.iskeyword(self.function_name):
            raise ValueError("函数名称不可为 Python 关键字。")
        arity = len(self.cases[0].args)
        distinct_inputs = set()
        for case in self.cases:
            if len(case.args) != arity:
                raise ValueError("所有核验用例必须有相同数量的参数。")
            for value in (*case.args, case.expected):
                _bounded(value)
            distinct_inputs.add(tuple((type(value), value) for value in case.args))
        if len(distinct_inputs) != len(self.cases):
            raise ValueError("请提供至少两个输入各异的核验用例。")
        if self.verify(self.starter_code).verified:
            raise ValueError("起始代码已经通过核验，请给出尚待学生完成的版本。")
        return self

    def verify(self, code: str) -> SandboxResult:
        total = len(self.cases)
        try:
            fn = _parse_function(code, self.function_name, len(self.cases[0].args))
        except UnsupportedExercise as exc:
            return SandboxResult(verified=False, passed=0, total=total, message=str(exc))
        parameters = [param.arg for param in fn.args.posonlyargs + fn.args.args]
        passed = 0
        for case in self.cases:
            try:
                value = _read_statements(fn.body, dict(zip(parameters, case.args)))
                if value is _NO_RETURN:
                    value = None
                if type(value) is type(case.expected) and value == case.expected:
                    passed += 1
            except (ArithmeticError, KeyError, TypeError, UnsupportedExercise):
                continue
        if passed != total:
            return SandboxResult(
                verified=False, passed=passed, total=total, message="还有用例未通过，请检查边界输入后重试。",
            )
        return SandboxResult(verified=True, passed=passed, total=total, message="服务端核验用例全部通过。")
