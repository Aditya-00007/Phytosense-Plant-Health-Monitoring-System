import time
from typing import Optional

from fastapi import APIRouter, Header
from pydantic import BaseModel

from app.core.database import get_conn
from app.routers.auth import _user_id_from_auth

router = APIRouter(prefix="/community", tags=["community"])


class CreatePostBody(BaseModel):
    text: str
    crop: str = "Tomato"


@router.get("/posts")
def list_posts():
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM community_posts ORDER BY created_at DESC LIMIT 50").fetchall()
    return [dict(r) for r in rows]


@router.post("/posts")
def create_post(body: CreatePostBody, authorization: Optional[str] = Header(None)):
    author = "Farmer"
    if authorization:
        try:
            uid = _user_id_from_auth(authorization)
            with get_conn() as conn:
                u = conn.execute("SELECT name FROM users WHERE id = ?", (uid,)).fetchone()
                if u:
                    author = u["name"]
        except Exception:
            pass

    now_ms = int(time.time() * 1000)
    with get_conn() as conn:
        cur = conn.execute(
            "INSERT INTO community_posts (author, crop, text, likes, comments, created_at) VALUES (?, ?, ?, 0, 0, ?)",
            (author, body.crop.strip() or "Tomato", body.text.strip(), now_ms),
        )
        row = conn.execute("SELECT * FROM community_posts WHERE id = ?", (cur.lastrowid,)).fetchone()
    return dict(row)
