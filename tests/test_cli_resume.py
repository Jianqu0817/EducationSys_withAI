"""The terminal must persist materials attached while resuming a lesson."""

import subprocess
import sys

from src.harness.course_workspace import CourseWorkspace
from src.harness.runtime import LearningHarnessRuntime


def test_resume_file_survives_a_fresh_cli_process(tmp_path, monkeypatch):
    monkeypatch.setenv("LH_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("FAKE_PROVIDER", "true")
    monkeypatch.setenv("PYTHONIOENCODING", "utf-8")
    original = tmp_path / "课程提纲.md"
    original.write_text("本课学习如何记录潮位。", encoding="utf-8")
    extra = tmp_path / "潮位 补充资料.md"
    passage = "TIDEZERO 表示岸边铜钉所定的水位零点。"
    extra.write_text(passage, encoding="utf-8")

    def chat(*args, commands="/quit\n"):
        return subprocess.run(
            [sys.executable, "-m", "src.harness.cli", "chat", "--fake", *args],
            input=commands, capture_output=True, encoding="utf-8", check=True, timeout=60,
        ).stdout

    chat("--learner", "tide-reader", "--topic", "潮位读数", "--file", str(original))
    runtime = LearningHarnessRuntime(force_fake=True)
    session, = runtime.sqlite_store.list_sessions()
    sid = session.session_id
    assert "已挂载" in chat("--resume", sid, "--file", str(extra))
    reopened = chat("--resume", sid, commands="请引用原文解释 TIDEZERO 的含义。\n/quit\n")

    view = CourseWorkspace(runtime, session.learner_id).view(sid)
    assert view["materials"] == [original.name, extra.name]
    assert runtime.jsonl_store.load_meta(sid).source_doc_ids == view["source_doc_ids"]
    assert passage in reopened
