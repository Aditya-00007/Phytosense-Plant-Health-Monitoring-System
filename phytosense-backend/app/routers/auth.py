import hashlib
import hmac
import os
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel

from app.core.database import get_conn

router = APIRouter(prefix="/auth", tags=["auth"])
TOKEN_SECRET = os.getenv("TOKEN_SECRET", "phytosense-dev-secret").encode()


def _hash_password(password: str) -> str:
    salt = os.urandom(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 100_000)
    return f"{salt.hex()}:{dk.hex()}"


def _verify_password(password: str, stored: str) -> bool:
    try:
        salt_hex, dk_hex = stored.split(":", 1)
        dk = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt_hex), 100_000)
        return hmac.compare_digest(dk.hex(), dk_hex)
    except Exception:
        return False


def _make_token(user_id: int) -> str:
    sig = hmac.new(TOKEN_SECRET, str(user_id).encode(), hashlib.sha256).hexdigest()
    return f"{user_id}.{sig}"


def _user_id_from_auth(authorization: Optional[str]) -> int:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing bearer token")
    token = authorization.split(" ", 1)[1].strip()
    try:
        uid_str, sig = token.split(".", 1)
        expected = hmac.new(TOKEN_SECRET, uid_str.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected):
            raise ValueError("bad sig")
        return int(uid_str)
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid bearer token")


def _row_to_user(row) -> dict:
    return {
        "id": row["id"],
        "name": row["name"],
        "email": row["email"],
        "phone": row["phone"],
        "farm_location": row["farm_location"],
        "farm_size": row["farm_size"],
        "farming_type": row["farming_type"],
        "irrigation": row["irrigation"],
        "Water_Availability": row["water_availability"],
        "Income": row["income"],
        "primary_crops": row["primary_crops"],
        "secondary_crops": row["secondary_crops"],
        "receive_weather_alerts": bool(row["receive_weather_alerts"]),
        "preferred_language": row["preferred_language"],
        "last_updated": row["last_updated"],
    }


class RegisterBody(BaseModel):
    name: str
    email: str
    password: str
    phone: Optional[str] = ""
    farm_location: Optional[str] = ""


class LoginBody(BaseModel):
    email: str
    password: str


class ProfileUpdateBody(BaseModel):
    name: Optional[str] = None
    phone: Optional[str] = None
    farm_location: Optional[str] = None
    farm_size: Optional[str] = None
    farming_type: Optional[str] = None
    irrigation: Optional[str] = None
    Water_Availability: Optional[str] = None
    Income: Optional[str] = None
    primary_crops: Optional[str] = None
    secondary_crops: Optional[str] = None
    receive_weather_alerts: Optional[bool] = None
    preferred_language: Optional[str] = None


@router.post("/register")
def register(body: RegisterBody):
    email = body.email.strip().lower()
    now = datetime.utcnow().isoformat()
    with get_conn() as conn:
        existing = conn.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
        if existing:
            raise HTTPException(status_code=400, detail="An account with this email already exists")
        cur = conn.execute(
            """
            INSERT INTO users (name, email, password_hash, phone, farm_location, last_updated)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (body.name.strip(), email, _hash_password(body.password), body.phone or "", body.farm_location or "", now),
        )
        uid = cur.lastrowid
        row = conn.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
    return {"token": _make_token(uid), "user": _row_to_user(row)}


@router.post("/login")
def login(body: LoginBody):
    email = body.email.strip().lower()
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
    if not row or not _verify_password(body.password, row["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    return {"token": _make_token(row["id"]), "user": _row_to_user(row)}


@router.put("/profile")
def update_profile(body: ProfileUpdateBody, authorization: Optional[str] = Header(None)):
    uid = _user_id_from_auth(authorization)
    now = datetime.utcnow().isoformat()
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="User not found")
        conn.execute(
            """
            UPDATE users SET
                name = ?, phone = ?, farm_location = ?, farm_size = ?, farming_type = ?,
                irrigation = ?, water_availability = ?, income = ?, primary_crops = ?,
                secondary_crops = ?, receive_weather_alerts = ?, preferred_language = ?, last_updated = ?
            WHERE id = ?
            """,
            (
                body.name if body.name is not None else row["name"],
                body.phone if body.phone is not None else row["phone"],
                body.farm_location if body.farm_location is not None else row["farm_location"],
                body.farm_size if body.farm_size is not None else row["farm_size"],
                body.farming_type if body.farming_type is not None else row["farming_type"],
                body.irrigation if body.irrigation is not None else row["irrigation"],
                body.Water_Availability if body.Water_Availability is not None else row["water_availability"],
                body.Income if body.Income is not None else row["income"],
                body.primary_crops if body.primary_crops is not None else row["primary_crops"],
                body.secondary_crops if body.secondary_crops is not None else row["secondary_crops"],
                int(body.receive_weather_alerts) if body.receive_weather_alerts is not None else row["receive_weather_alerts"],
                body.preferred_language if body.preferred_language is not None else row["preferred_language"],
                now,
                uid,
            ),
        )
        updated = conn.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
    return {"user": _row_to_user(updated)}
