"""Zhihu is a source for the existing intake, lesson, and citation flow."""
import json
import sys

import pytest
from fastapi.testclient import TestClient

from src.api.app import create_app
from src.grounding import zhihu
from src.harness.providers.registry import HarnessSettings


@pytest.fixture
def client(tmp_path):
    settings = HarnessSettings(lh_data_dir=str(tmp_path), zhihu_cli_path=sys.executable, _env_file=None)
    with TestClient(create_app(settings=settings, force_fake=True)) as active:
        yield active


def test_cli_result_reaches_intake_teacher_and_citation(client, monkeypatch):
    url = "https://www.zhihu.com/question/123/answer/456"
    passage = "三户的收入均值与中位数可以同时上升，即使其中两户收入下降。"

    async def run_cli(argv, timeout, *, access_secret):
        assert argv[1:] == ["search", "zhihu", "--query", "均值和中位数", "--count", "10"]
        item = {"Title": "统计量的适用范围", "AuthorName": "测试作者", "Url": url, "ContentText": passage}
        return 0, json.dumps({"Code": 0, "Data": {"Items": [item]}}), ""

    monkeypatch.setattr(zhihu, "_run_cli_subprocess", run_cli)
    result, = client.get("/api/zhihu/search", params={"query": "均值和中位数"}).raise_for_status().json()["results"]
    course = client.post("/api/courses/intake").raise_for_status().json()["course_id"]
    material_url = f"/api/courses/{course}/materials/zhihu"
    intake = f"/api/courses/intake/{course}"
    attached = client.post(material_url, json=result).raise_for_status().json()["doc_id"]
    doc = client.get(f"/api/grounding/{attached}").raise_for_status().json()
    assert (doc["source_url"], doc["source_form"], doc["tier"], doc["author"]) == (url, "summary", "tier3", "测试作者")
    assert passage in doc["chunks"][0]["text"]

    first = client.post(intake + "/messages", json={"message": "我想读懂这段统计讨论。"}).raise_for_status().json()
    assert first["view"]["materials"] == [result["title"]]
    assert client.app.state.runtime.sqlite_store.get_intake(course).decision["materials"] == "已附材料"
    client.post(intake + "/messages", json={"message": "我想能判断这些数能推出什么。"}).raise_for_status()
    # Retrying an acknowledged import must not invalidate the agreed lesson.
    assert client.post(material_url, json=result).raise_for_status().json()["doc_id"] == attached
    assert client.get(intake).json()["phase"] == "ready"
    prepared = client.post(intake + "/prepare").raise_for_status().json()
    assert prepared["session_id"] == course and prepared["session"]["source_doc_ids"] == [attached]
    client.post(f"/api/sessions/{course}/turns", json={"message": "请引用原文，解释中位数。"}).raise_for_status()
    body = client.get(f"/api/sessions/{course}/stream?after_seq=0").raise_for_status().text
    assert "event: run_finished" in body and "event: source_highlight" in body
    assert doc["chunks"][0]["anchor_id"] in body and url in body


def test_pasted_passage_keeps_provenance_and_survives_reopen(client):
    course = client.post("/api/courses/intake").json()["course_id"]
    path = f"/api/courses/{course}/materials/zhihu"
    source = {"url": "https://zhuanlan.zhihu.com/p/123", "title": "示例讨论", "author": "原作者",
              "excerpt": "甲段。\n\n读者选取的乙段。", "form": "excerpt"}
    original = client.post(path, json=source).raise_for_status().json()["doc_id"]
    summary = client.post(path, json={**source, "form": "summary"}).raise_for_status().json()["doc_id"]
    assert original != summary
    reopened = client.get(f"/api/courses/intake/{course}").json()
    assert reopened["source_doc_ids"] == [original, summary]
    doc = client.get(f"/api/grounding/{original}").json()
    assert (doc["source_form"], doc["tier"], doc["author"]) == ("excerpt", "tier1", "原作者")
    assert [p["text"] for p in doc["chunks"]] == ["甲段。", "读者选取的乙段。"]
    assert client.post(path, json={**source, "url": "https://example.org/post/1"}).status_code == 422
    assert client.post(path, json={**source, "excerpt": "   "}).status_code == 422
    assert client.post("/api/courses/missing/materials/zhihu", json=source).status_code == 404


def test_search_failure_still_allows_manual_import(client, monkeypatch):
    async def missing_credential(*args, **kwargs):
        raise zhihu.ZhihuSourceError("credential unavailable", code="AUTH_REQUIRED", transport="cli")

    monkeypatch.setattr(zhihu, "_run_cli_subprocess", missing_credential)
    response = client.get("/api/zhihu/search", params={"query": "中位数"})
    assert response.status_code == 503 and "粘贴原段" in response.json()["detail"]
    course = client.post("/api/courses/intake").json()["course_id"]
    response = client.post(f"/api/courses/{course}/materials/zhihu", json={
        "url": "https://www.zhihu.com/question/123", "excerpt": "读者提供的选段。", "form": "excerpt",
    })
    assert response.status_code == 200
