import httpx
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app.core.config import TRANSLATION_API_KEY

router = APIRouter(tags=["translate"])
SARVAM_URL = "https://api.sarvam.ai/translate"

LANG_MAP = {
    "en": "en-IN",
    "hi": "hi-IN",
    "mr": "mr-IN",
    "gu": "gu-IN",
    "bn": "bn-IN",
}


class TranslateRequest(BaseModel):
    text: str
    target_lang: str = "hi"
    source_lang: str = "en"


@router.post("/translate")
async def translate_text(payload: TranslateRequest):
    text = payload.text.strip()
    if not text or payload.target_lang == payload.source_lang:
        return {"translated_text": text}

    if not TRANSLATION_API_KEY:
        raise HTTPException(status_code=503, detail="TRANSLATION_API_KEY is not configured.")

    target_code = LANG_MAP.get(payload.target_lang, "hi-IN")
    source_code = LANG_MAP.get(payload.source_lang, "en-IN")

    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.post(
            SARVAM_URL,
            headers={"api-subscription-key": TRANSLATION_API_KEY, "Content-Type": "application/json"},
            json={
                "input": text[:1900],
                "source_language_code": source_code,
                "target_language_code": target_code,
                "model": "sarvam-translate:v1",
            },
        )
    if resp.status_code != 200:
        raise HTTPException(status_code=502, detail=f"Sarvam Translate error ({resp.status_code})")

    data = resp.json()
    return {"translated_text": data.get("translated_text", text)}
