import asyncio
import httpx

from app.core.database import init_db
from app.main import app


def _request(method: str, path: str, **kwargs):
    init_db()

    async def _run():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            return await client.request(method, path, **kwargs)

    return asyncio.run(_run())


def test_soil_profile_create_and_list():
    create_res = _request(
        "POST",
        "/soil/profiles",
        json={
            "user_id": "test_farmer",
            "name": "East Plot",
            "moisture": 62.0,
            "color_index": 0.15,
            "sand_percent": 25.0,
            "soil_age_days": 45,
            "location": "Pune, Maharashtra",
        },
    )
    assert create_res.status_code == 200
    created = create_res.json()
    assert created["name"] == "East Plot"
    assert created["soil_type"] == "Black Cotton (Regur)"

    list_res = _request("GET", "/soil/profiles", params={"user_id": "test_farmer"})
    assert list_res.status_code == 200
    assert any(p["id"] == created["id"] for p in list_res.json())


def test_implicit_soil_by_location():
    res = _request("GET", "/soil/implicit", params={"location": "Ratnagiri, Maharashtra"})
    assert res.status_code == 200
    assert "Lateritic" in res.json()["soil_type"]
