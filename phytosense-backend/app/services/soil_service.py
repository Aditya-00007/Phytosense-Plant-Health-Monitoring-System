from datetime import datetime
from typing import Optional

from app.core.database import get_conn
from app.schemas.soil import SoilProfileCreate, SoilProfileOut

REGION_SOIL_DEFAULTS = {
    "konkan": {"soil_type": "Lateritic Red", "color_index": 0.45, "sand_percent": 52.0, "moisture": 65.0, "ph": 5.8},
    "marathwada": {"soil_type": "Black Cotton (Regur)", "color_index": 0.12, "sand_percent": 22.0, "moisture": 45.0, "ph": 7.6},
    "vidarbha": {"soil_type": "Black Cotton (Regur)", "color_index": 0.15, "sand_percent": 24.0, "moisture": 46.0, "ph": 7.5},
    "khandesh": {"soil_type": "Medium Black", "color_index": 0.25, "sand_percent": 32.0, "moisture": 48.0, "ph": 7.2},
    "western maharashtra": {"soil_type": "Loamy / Medium Black", "color_index": 0.30, "sand_percent": 38.0, "moisture": 52.0, "ph": 6.8},
}

CITY_TO_REGION = {
    "pune": "western maharashtra",
    "satara": "western maharashtra",
    "sangli": "western maharashtra",
    "kolhapur": "western maharashtra",
    "solapur": "western maharashtra",
    "nashik": "khandesh",
    "jalgaon": "khandesh",
    "dhule": "khandesh",
    "mumbai": "konkan",
    "thane": "konkan",
    "ratnagiri": "konkan",
    "raigad": "konkan",
    "nagpur": "vidarbha",
    "amravati": "vidarbha",
    "akola": "vidarbha",
    "aurangabad": "marathwada",
    "latur": "marathwada",
    "nanded": "marathwada",
}


def infer_soil_type(color_index: float, sand_percent: float) -> str:
    if sand_percent >= 65:
        return "Sandy Loam" if color_index >= 0.5 else "Red Sandy"
    if color_index <= 0.22:
        return "Black Cotton (Regur)"
    if color_index <= 0.48:
        return "Red / Lateritic Loam"
    if color_index <= 0.72:
        return "Brown Loamy"
    return "Alluvial / Light Sandy"


def resolve_implicit_soil(location: str = "") -> dict:
    lower = (location or "").lower()
    for city, region in CITY_TO_REGION.items():
        if city in lower:
            return {**REGION_SOIL_DEFAULTS[region], "soil_age_days": 30, "location": location, "is_implicit": True}
    for region, defaults in REGION_SOIL_DEFAULTS.items():
        if region in lower:
            return {**defaults, "soil_age_days": 30, "location": location, "is_implicit": True}
    return {"soil_type": "Loamy", "color_index": 0.35, "sand_percent": 40.0, "moisture": 50.0, "ph": 6.7, "soil_age_days": 30, "location": location, "is_implicit": True}


def create_soil_profile(payload: SoilProfileCreate) -> SoilProfileOut:
    soil_type = payload.soil_type or infer_soil_type(payload.color_index, payload.sand_percent)
    now = datetime.utcnow().isoformat()
    with get_conn() as conn:
        cur = conn.execute(
            """
            INSERT INTO soil_profiles (user_id, name, moisture, color_index, soil_type, sand_percent, soil_age_days, ph, compost_last_used, location, is_implicit, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                payload.user_id,
                payload.name.strip(),
                payload.moisture,
                payload.color_index,
                soil_type,
                payload.sand_percent,
                payload.soil_age_days,
                payload.ph,
                payload.compost_last_used,
                payload.location,
                1 if payload.is_implicit else 0,
                now,
            ),
        )
        row_id = cur.lastrowid
    return SoilProfileOut(
        id=row_id,
        user_id=payload.user_id,
        name=payload.name.strip(),
        moisture=payload.moisture,
        color_index=payload.color_index,
        soil_type=soil_type,
        sand_percent=payload.sand_percent,
        soil_age_days=payload.soil_age_days,
        ph=payload.ph,
        compost_last_used=payload.compost_last_used,
        location=payload.location,
        is_implicit=payload.is_implicit,
        created_at=now,
    )


def list_soil_profiles(user_id: str = "default") -> list[SoilProfileOut]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM soil_profiles WHERE user_id = ? ORDER BY id DESC LIMIT 25",
            (user_id,),
        ).fetchall()
    return [
        SoilProfileOut(
            id=r["id"],
            user_id=r["user_id"],
            name=r["name"],
            moisture=r["moisture"],
            color_index=r["color_index"],
            soil_type=r["soil_type"],
            sand_percent=r["sand_percent"],
            soil_age_days=r["soil_age_days"],
            ph=r["ph"],
            compost_last_used=r["compost_last_used"] if "compost_last_used" in r.keys() else "1-3 months ago",
            location=r["location"],
            is_implicit=bool(r["is_implicit"]),
            created_at=r["created_at"],
        )
        for r in rows
    ]


def get_soil_profile_by_id(profile_id: int) -> Optional[dict]:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM soil_profiles WHERE id = ?", (profile_id,)).fetchone()
    return dict(row) if row else None
