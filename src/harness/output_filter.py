"""Split model thought blocks and clean learner-facing prose, including split stream markers."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field

_TAGS = ("<think>", "</think>", "<internal>", "</internal>")
_JSON = json.JSONDecoder()
_SPECIAL = re.compile(r"<")
_STRUCTURED = re.compile(r"[<{\[]")
_IDS = r"(?:GD|DG|PP|MS|FS|RU|MC|DP)_\d{3}"
_ID_LIST = rf"{_IDS}(?:[ ,，、/]+{_IDS})*"
_MARKERS = re.compile(
    rf"[（(\[【]\s*{_ID_LIST}\s*[）)\]】]|\bOUTPUT_ROLE:\s*\w+"
    rf"|(?<![a-z0-9_])(?:{_IDS}|stage_[a-z0-9_]+|(?:bp|doc)_[a-f0-9]+)(?![a-z0-9_])",
    re.IGNORECASE | re.ASCII,
)
_STEMS = "gd_ dg_ pp_ ms_ fs_ ru_ mc_ dp_ output_role stage_ bp_ doc_".split()
_MARKER_TAIL = re.compile(r"(?:[（(\[【][ \t]*)?(?:[a-z0-9_]+(?::\s*\w*)?)?[ \t]*\Z", re.I | re.A)
_BLANK_LINES = re.compile(r"\n(?:[ \t]*\n){2,}")
_LINE_END = re.compile(r"\n\s*\Z")
_TOOL_NAMES = r"highlight_source|patch_whiteboard|emit_interaction_card|advance_stage|log_learning_signal|research_topic"
_NAMED_TOOL = rf"[\x60'“「]?(?:{_TOOL_NAMES})"
_TOOL_TALK = re.compile(
    rf"^\s*(?:(?:好问题|好的|好|为了[^，,\n]{{1,24}})[，,]\s*)?"
    rf"(?:(?:接下来|现在|首先|我(?:们)?|让我|先|需要|准备|计划|想|会|将|要|得)\s*)*"
    rf"(?:(?:调用|触发|执行)\s*(?:{_NAMED_TOOL}|(?:[\w-]{{1,18}}\s*)?工具)|使用\s*{_NAMED_TOOL})"
    rf"|^\s*(?:(?:first|now)[, ]+)?(?:(?:i(?:\s+(?:will|should|need to|must)|[’']ll)"
    rf"|let me|let's|we (?:need to|should)|need to)\s+)?"
    rf"(?:(?:invoke|call(?:ing)?|run)\s+(?:(?:the|a)\s+)?(?:{_NAMED_TOOL}|tool\b)"
    rf"|(?:use|using)\s+{_NAMED_TOOL})"
    rf"|^\s*(?:工具调用\s*[:：]|(?:tool|function)\s*(?:call|:)|[\x60 ]*(?:{_TOOL_NAMES})\s*\()",
    re.I,
)
_TOOL_FRAGMENT = re.compile(rf"{_TOOL_NAMES}|[{{}}]|\b(?:args|arguments|payload|operation)\s*[:=]", re.I)
_SENTENCE_END = re.compile(r"[。！？.!?；;\n]")
_OPENING = tuple("我 先 需要 接下来 现在 为了 让我 准备 调用 使用 好， 好的 好问题 i i' i’ll".split()) + (
    "let me", "let's", "we need", "we should", "first", "now", "need to", "calling", "using", "tool", "function", "工具调用",
    *_TOOL_NAMES.split("|"),
)


@dataclass
class StreamChannelSplitter:
    """Recognize complete thought tags only; retain everything in the original stream."""

    raw_chunks: list[str] = field(default_factory=list)
    thought_chunks: list[str] = field(default_factory=list)
    _tags: list[str] = field(default_factory=list)
    _pending: str = ""

    @property
    def raw_content(self) -> str:
        return "".join(self.raw_chunks)

    @property
    def internal_thought(self) -> str:
        return "".join(self.thought_chunks)

    def feed_thinking(self, text: str) -> None:
        self.thought_chunks.append(text)

    def feed(self, chunk: str, *, protect_json: bool = False) -> tuple[str, str]:
        if not chunk:
            return "", ""
        self.raw_chunks.append(chunk)
        data, self._pending = self._pending + chunk, ""
        visible, private = [], []
        cursor = 0
        while match := (_STRUCTURED if protect_json else _SPECIAL).search(data, cursor):
            target = private if self._tags else visible
            start = match.start()
            target.append(data[cursor:start])
            cursor = match.end()
            if match.group() != "<":
                if not self._tags:
                    try:
                        _, cursor = _JSON.raw_decode(data, start)
                    except ValueError:
                        pass
                target.append(data[start:cursor])
                continue
            probe = data[start:start + len("</internal>")].casefold()
            if tag := next((tag for tag in _TAGS if probe.startswith(tag)), None):
                name = tag.strip("</>")
                if not tag.startswith("</"):
                    self._tags.append(name)
                elif self._tags and self._tags[-1] == name:
                    self._tags.pop()
                cursor = start + len(tag)
            elif any(tag.startswith(probe) for tag in _TAGS):
                self._pending = data[start:]
                break
            else:
                target.append("<")
        else:
            (private if self._tags else visible).append(data[cursor:])
        private_text = "".join(private)
        self.feed_thinking(private_text)
        return "".join(visible), private_text

    def flush(self) -> tuple[str, str]:
        tail, self._pending = self._pending, ""
        if self._tags:
            self.feed_thinking(tail)
            return "", tail
        return tail, ""


@dataclass
class UserTextFilter:
    """Hold a possible opening tool note and partial internal identifier, not the teaching body."""

    _opening: str | None = ""
    _pending: str = ""
    _line_end: str = ""
    _suppressed: str = ""

    def feed(self, text: str, *, final: bool = False) -> str:
        if self._opening is not None:
            self._opening += text
            candidate = self._opening.lstrip().casefold()
            if not final and not candidate:
                return ""
            possible = any(candidate.startswith(prefix) or prefix.startswith(candidate) for prefix in _OPENING)
            end = _SENTENCE_END.search(self._opening)
            if possible and not final and not end and len(self._opening) < 160:
                return ""
            text, self._opening = self._opening, None
            boundary = end.end() if end else len(text)
            if possible and _TOOL_TALK.search(text[:boundary]):
                self._suppressed, text = text[:boundary], text[boundary:].lstrip()
        data, self._pending = self._pending + text, ""
        if not final and (match := _MARKER_TAIL.search(data)) and match.group():
            word = match.group().strip("（([【 \t").casefold()
            if any(stem.startswith(word) or word.startswith(stem) for stem in _STEMS):
                data, self._pending = data[:match.start()], match.group()
        data, self._line_end = self._line_end + _MARKERS.sub("", data), ""
        if not final and (tail := _LINE_END.search(data)):
            data, self._line_end = data[:tail.start()], tail.group()
        return _BLANK_LINES.sub("\n\n", data)

    def fallback_text(self) -> str:
        """Recover a readable clause from a prelude only if the teacher never gave a body."""
        parts = re.split(r"[,，:：]", self._suppressed, maxsplit=1)
        if len(parts) == 2 and not (_TOOL_TALK.search(parts[1]) or _TOOL_FRAGMENT.search(parts[1])):
            return _MARKERS.sub("", parts[1]).strip()
        return ""


def sanitize_user_text(text: str) -> str:
    """Clean prose for display; apply this only to displayed fields of a structured response."""
    splitter = StreamChannelSplitter()
    visible, _ = splitter.feed(text)
    tail, _ = splitter.flush()
    return UserTextFilter().feed(visible + tail, final=True)
