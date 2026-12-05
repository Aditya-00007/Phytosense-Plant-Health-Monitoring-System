"""Authenticated Cloudinary upload signatures and media cleanup."""
import hashlib
import time
from typing import Literal
from uuid import uuid4

import httpx
from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field

from app.core.config import (
    CLOUDINARY_API_KEY,
    CLOUDINARY_API_SECRET,
    CLOUDINARY_CLOUD_NAME,
    SUPABASE_PUBLISHABLE_KEY,
    SUPABASE_URL,
)

router = APIRouter(prefix="/community/media", tags=["community-media"])


class SignatureRequest(BaseModel):
    media_type: Literal["image", "video"]
    content_type: str = Field(min_length=3, max_length=100)
    size_bytes: int = Field(gt=0, le=40 * 1024 * 1024)


class DeleteRequest(BaseModel):
    public_id: str = Field(min_length=1, max_length=240)
    resource_type: Literal["image", "video"]


class ProfilePhotoRequest(BaseModel):
    content_type: str = Field(min_length=3, max_length=100)
    size_bytes: int = Field(gt=0, le=5 * 1024 * 1024)


class ProfilePhotoDeleteRequest(BaseModel):
    public_id: str = Field(min_length=1, max_length=240)


async def _user_id(authorization: str | None) -> str:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Sign in to upload community media")
    if not SUPABASE_URL or not SUPABASE_PUBLISHABLE_KEY:
        raise HTTPException(status_code=503, detail="Supabase auth is not configured on the backend")
    try:
        async with httpx.AsyncClient(timeout=8) as client:
            response = await client.get(
                f"{SUPABASE_URL}/auth/v1/user",
                headers={"apikey": SUPABASE_PUBLISHABLE_KEY, "Authorization": authorization},
            )
        if response.status_code != 200:
            raise HTTPException(status_code=401, detail="Your session is invalid or expired")
        user = response.json()
        if not user.get("id"):
            raise HTTPException(status_code=401, detail="Your session is invalid")
        return user["id"]
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail="Could not verify your sign-in session") from exc


def _require_cloudinary() -> None:
    if not all((CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET)):
        raise HTTPException(status_code=503, detail="Cloudinary is not configured on the backend")


def _signature(params: dict[str, str]) -> str:
    canonical = "&".join(f"{key}={params[key]}" for key in sorted(params))
    return hashlib.sha1(f"{canonical}{CLOUDINARY_API_SECRET}".encode()).hexdigest()


@router.post("/upload-signature")
async def upload_signature(
    payload: SignatureRequest,
    authorization: str | None = Header(default=None),
):
    user_id = await _user_id(authorization)
    _require_cloudinary()
    valid_types = {
        "image": {"image/jpeg", "image/png", "image/webp"},
        "video": {"video/mp4", "video/quicktime", "video/webm"},
    }
    if payload.content_type.lower() not in valid_types[payload.media_type]:
        raise HTTPException(status_code=415, detail="Unsupported media format")
    size_limit = 40 * 1024 * 1024 if payload.media_type == "video" else 15 * 1024 * 1024
    if payload.size_bytes > size_limit:
        raise HTTPException(status_code=413, detail="Media exceeds the allowed file size")

    timestamp = str(int(time.time()))
    public_id = f"community/{user_id}/{uuid4().hex}"
    signed_params = {"public_id": public_id, "timestamp": timestamp}
    return {
        **signed_params,
        "signature": _signature(signed_params),
        "api_key": CLOUDINARY_API_KEY,
        "cloud_name": CLOUDINARY_CLOUD_NAME,
        "resource_type": payload.media_type,
    }


@router.post("/delete")
async def delete_media(
    payload: DeleteRequest,
    authorization: str | None = Header(default=None),
):
    user_id = await _user_id(authorization)
    _require_cloudinary()
    if not payload.public_id.startswith(f"community/{user_id}/"):
        raise HTTPException(status_code=403, detail="You can only delete your own media")
    timestamp = str(int(time.time()))
    params = {
        "invalidate": "true",
        "public_id": payload.public_id,
        "timestamp": timestamp,
    }
    params["signature"] = _signature(params)
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            response = await client.post(
                f"https://api.cloudinary.com/v1_1/{CLOUDINARY_CLOUD_NAME}/{payload.resource_type}/destroy",
                data={**params, "api_key": CLOUDINARY_API_KEY},
            )
        response.raise_for_status()
        result = response.json()
        if result.get("result") not in {"ok", "not found"}:
            raise HTTPException(status_code=502, detail="Cloudinary could not delete the media")
        return {"deleted": True}
    except httpx.HTTPStatusError as exc:
        raise HTTPException(status_code=502, detail="Cloudinary media deletion failed") from exc
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail="Cloudinary is unavailable") from exc


@router.post("/profile-photo/upload-signature")
async def profile_photo_upload_signature(
    payload: ProfilePhotoRequest,
    authorization: str | None = Header(default=None),
):
    user_id = await _user_id(authorization)
    _require_cloudinary()
    if payload.content_type.lower() not in {"image/jpeg", "image/png"}:
        raise HTTPException(status_code=415, detail="Profile photos must be JPG or PNG")
    public_id = f"profiles/{user_id}/{uuid4().hex}"
    timestamp = str(int(time.time()))
    signed_params = {"public_id": public_id, "timestamp": timestamp}
    return {
        **signed_params,
        "signature": _signature(signed_params),
        "api_key": CLOUDINARY_API_KEY,
        "cloud_name": CLOUDINARY_CLOUD_NAME,
        "resource_type": "image",
    }


@router.post("/profile-photo/delete")
async def delete_profile_photo(
    payload: ProfilePhotoDeleteRequest,
    authorization: str | None = Header(default=None),
):
    user_id = await _user_id(authorization)
    _require_cloudinary()
    if not payload.public_id.startswith(f"profiles/{user_id}/"):
        raise HTTPException(status_code=403, detail="You can only delete your own profile photos")
    timestamp = str(int(time.time()))
    params = {"invalidate": "true", "public_id": payload.public_id, "timestamp": timestamp}
    params["signature"] = _signature(params)
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            response = await client.post(
                f"https://api.cloudinary.com/v1_1/{CLOUDINARY_CLOUD_NAME}/image/destroy",
                data={**params, "api_key": CLOUDINARY_API_KEY},
            )
        response.raise_for_status()
        result = response.json()
        if result.get("result") not in {"ok", "not found"}:
            raise HTTPException(status_code=502, detail="Cloudinary could not delete the old profile photo")
        return {"deleted": True}
    except httpx.HTTPStatusError as exc:
        raise HTTPException(status_code=502, detail="Cloudinary profile photo deletion failed") from exc
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail="Cloudinary is unavailable") from exc
