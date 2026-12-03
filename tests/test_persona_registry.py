from base64 import b64decode
from io import BytesIO
import json
import shutil
from types import SimpleNamespace
from zipfile import ZipFile

from fastapi import FastAPI
from fastapi.testclient import TestClient

from src.api.routes_personas import create_personas_router
from src.grounding.image_gen import EXPRESSION_LABELS
from src.grounding.persona_registry import PersonaRegistry
from src.harness.personas import load_personas


WORKSHOP = "/api/personas/workshop"
PNG = b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nWQAAAAASUVORK5CYII=")


def _client(data_dir, peer="127.0.0.1"):
    app = FastAPI()
    app.include_router(create_personas_router(SimpleNamespace(data_dir=data_dir)))
    return TestClient(app, base_url="http://127.0.0.1", client=(peer, 50000))


def _zip(entries):
    data = BytesIO()
    with ZipFile(data, "w") as archive:
        for name, content in entries.items():
            archive.writestr(name, content)
    return {"archive": ("test.zip", data.getvalue(), "application/zip")}


def test_sprite_import_and_local_manifest_overrides_reload_without_restart(tmp_path):
    registry = PersonaRegistry(tmp_path)
    base = load_personas(tmp_path)
    with _client(tmp_path) as client:
        response = client.post(WORKSHOP + "/import", files={
            key: (key + ".png", PNG, "image/png") for key in EXPRESSION_LABELS
        }, data={"metadata": json.dumps({
            "id": "custom_test", "name": "夏老师", "style_prompt": "语气利落",
            "catchphrase": "我们推一步", "minimax_voice_id": "voice_test",
        })})
        assert response.status_code == 201, response.text
        assert response.json()["persona"]["deletable"]
        assets = "/api/personas/assets/custom_test/"
        assert client.get(assets + "sprites/curious.png").content == PNG
        assert "voice" not in client.get(assets + "character.json").json()
        assert client.get(assets + "sprites/unlisted.png").status_code == 404
        assert "我们推一步" in registry.classroom_catalog(base).teacher("custom_test").voice

        override = registry.user_dir / "mentor_warm"
        shutil.copytree(registry.builtin_dir / "mentor_warm", override)
        manifest = override / "character.json"
        character = json.loads(manifest.read_text(encoding="utf-8"))
        for name in ("本地暖予", "改名后的暖予"):
            manifest.write_text(json.dumps({**character, "name": name}), encoding="utf-8")
            assert registry.classroom_catalog(base).teacher("mentor_warm").name == name
            assert client.get("/api/personas/assets/mentor_warm/character.json").json()["name"] == name

        assert client.delete(WORKSHOP + "/custom_test").json() == {"deleted": "custom_test"}
        assert client.get(assets + "character.json").status_code == 404
        assert registry.get("custom_test") is None


def test_zip_paths_and_model_dependencies_are_checked_before_install(tmp_path):
    model = {
        "Version": 3, "FileReferences": {"Moc": "test.moc3", "Textures": ["texture.png"],
                                         "Expressions": [{"Name": "quiet", "File": "quiet.exp3.json"}]},
    }
    entries = {
        "wrapper/character.json": json.dumps({
            "id": "avatar_live", "name": "Live", "rig_type": "live2d",
            "sprites": {"neutral": "portrait.png"}, "portrait": "portrait.png",
            "live2d": {"model": "model/test.model3.json", "expression_map": {"neutral": "quiet"}},
        }),
        "wrapper/portrait.png": PNG,
        "wrapper/model/texture.png": PNG,
        "wrapper/model/test.moc3": b"MOC3x",
        "wrapper/model/test.model3.json": json.dumps(model),
        "wrapper/model/quiet.exp3.json": '{"Type":"Live2D Expression","Parameters":[]}',
    }
    with _client(tmp_path) as client:
        response = client.post(WORKSHOP + "/import", files=_zip({**entries, "../escape.png": PNG}))
        assert response.status_code == 422 and "路径不安全" in response.text
        model["FileReferences"]["Textures"] = ["//example.com/texture.png"]
        response = client.post(WORKSHOP + "/import", files=_zip({
            **entries, "wrapper/model/test.model3.json": json.dumps(model),
        }))
        assert response.status_code == 422
        assert list((tmp_path / "personas").iterdir()) == []
        assert not (tmp_path / "escape.png").exists()

        preview = client.post(WORKSHOP + "/preview", files=_zip(entries))
        assert preview.status_code == 200 and preview.json()["portrait"].startswith("data:image/png;")
        assert list((tmp_path / "personas").iterdir()) == []
        response = client.post(WORKSHOP + "/import", files=_zip(entries))
        assert response.status_code == 201, response.text
        assets = "/api/personas/assets/avatar_live/model/"
        assert client.get(assets + "test.moc3").content == b"MOC3x"
        assert client.get(assets + "quiet.exp3.json").headers["x-content-type-options"] == "nosniff"


def test_builtins_cannot_be_deleted_even_with_local_override_and_workshop_is_local(tmp_path):
    registry = PersonaRegistry(tmp_path)
    registry.user_dir.mkdir()
    shutil.copytree(registry.builtin_dir / "zhipu_xiaoz", registry.user_dir / "zhipu_xiaoz")
    with _client(tmp_path) as client:
        builtin_assets = "/api/personas/assets/mentor_warm/"
        assert client.get(builtin_assets + "character.json").json()["id"] == "mentor_warm"
        assert client.get(builtin_assets + "portrait.webp").headers["content-type"] == "image/webp"
        details = client.get(WORKSHOP).json()
        assert "{{appearance}}" in details["prompt_template"]
        item = next(persona for persona in details["personas"] if persona["id"] == "zhipu_xiaoz")
        assert item["source"] == "user" and not item["deletable"]
        assert client.delete(WORKSHOP + "/zhipu_xiaoz").status_code == 403
        assert (registry.user_dir / "zhipu_xiaoz" / "character.json").is_file()
        assert client.get(WORKSHOP, headers={"Origin": "https://example.com"}).status_code == 403
    with _client(tmp_path, peer="198.51.100.11") as remote:
        assert remote.get(WORKSHOP).status_code == 403
