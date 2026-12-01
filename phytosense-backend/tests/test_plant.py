import asyncio
import io
import httpx
import numpy as np
from PIL import Image

from app.core.database import init_db
from app.main import app


def _make_textured_leaf_png() -> bytes:
    """Create a 224x224 green leaf-like image with vein texture (passes blur & foliage checks)."""
    rng = np.random.default_rng(42)
    arr = np.zeros((224, 224, 3), dtype=np.uint8)
    arr[:, :, 0] = rng.integers(30, 75, size=(224, 224), dtype=np.uint8)
    arr[:, :, 1] = rng.integers(120, 195, size=(224, 224), dtype=np.uint8)
    arr[:, :, 2] = rng.integers(25, 65, size=(224, 224), dtype=np.uint8)
    buf = io.BytesIO()
    Image.fromarray(arr, mode="RGB").save(buf, format="PNG")
    return buf.getvalue()


def _make_solid_png(color=(120, 120, 120)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (224, 224), color).save(buf, format="PNG")
    return buf.getvalue()


def _make_non_plant_png() -> bytes:
    rng = np.random.default_rng(7)
    arr = np.zeros((224, 224, 3), dtype=np.uint8)
    arr[:, :, 0] = rng.integers(40, 90, size=(224, 224), dtype=np.uint8)
    arr[:, :, 1] = rng.integers(50, 95, size=(224, 224), dtype=np.uint8)
    arr[:, :, 2] = rng.integers(160, 230, size=(224, 224), dtype=np.uint8)
    buf = io.BytesIO()
    Image.fromarray(arr, mode="RGB").save(buf, format="PNG")
    return buf.getvalue()


def _request(method: str, path: str, **kwargs):
    init_db()

    async def _run():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            return await client.request(method, path, **kwargs)

    return asyncio.run(_run())


def test_health():
    res = _request("GET", "/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_predict_plant_valid_image():
    res = _request(
        "POST",
        "/predict",
        files={"image": ("leaf.png", _make_textured_leaf_png(), "image/png")},
        data={"crop": "Tomato", "plant_age": "Fruiting", "language": "hinglish"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["crop"] == "Tomato"
    assert body["language"] == "hinglish"
    assert 0.0 <= body["confidence"] <= 1.0
    assert body["disease_result"]["label"]
    assert body["pest_result"]["label"]
    assert body["nutrient_result"]["label"]
    assert isinstance(body["fertilizers"], list)
    assert isinstance(body["symptoms"], list) and len(body["symptoms"]) > 0


def test_predict_rejects_blurry_image():
    res = _request(
        "POST",
        "/predict",
        files={"image": ("blurry.png", _make_solid_png((40, 150, 50)), "image/png")},
        data={"crop": "Tomato"},
    )
    assert res.status_code == 422
    assert res.json()["detail"]["code"] == "BLURRY_IMAGE"


def test_predict_rejects_non_plant_image():
    res = _request(
        "POST",
        "/predict",
        files={"image": ("sky.png", _make_non_plant_png(), "image/png")},
        data={"crop": "Tomato"},
    )
    assert res.status_code == 422
    assert res.json()["detail"]["code"] == "NOT_A_PLANT"


def test_predict_rejects_non_image():
    res = _request(
        "POST",
        "/predict",
        files={"image": ("notes.txt", b"not an image", "text/plain")},
        data={"crop": "Tomato"},
    )
    assert res.status_code == 400
    assert "detail" in res.json()
