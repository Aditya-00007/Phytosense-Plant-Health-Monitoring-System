import asyncio
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app.core.config import TRANSLATION_API_KEY
from app.core.http_client import get_http_client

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


class TranslateBatchRequest(BaseModel):
    texts: list[str]
    target_lang: str = "hi"
    source_lang: str = "en"


async def _sarvam_translate_one(text: str, source_code: str, target_code: str) -> str:
    clean = text.strip()
    if not clean or source_code == target_code or not TRANSLATION_API_KEY:
        return clean
    client = get_http_client()
    resp = await client.post(
        SARVAM_URL,
        timeout=6.0,
        headers={"api-subscription-key": TRANSLATION_API_KEY, "Content-Type": "application/json"},
        json={
            "input": clean[:1900],
            "source_language_code": source_code,
            "target_language_code": target_code,
            "model": "sarvam-translate:v1",
        },
    )
    if resp.status_code != 200:
        raise HTTPException(status_code=502, detail=f"Sarvam Translate error ({resp.status_code})")
    return resp.json().get("translated_text", clean)


@router.post("/translate")
async def translate_text(payload: TranslateRequest):
    text = payload.text.strip()
    if not text or payload.target_lang == payload.source_lang:
        return {"translated_text": text}
    if not TRANSLATION_API_KEY:
        raise HTTPException(status_code=503, detail="TRANSLATION_API_KEY is not configured.")

    target_code = LANG_MAP.get(payload.target_lang, "hi-IN")
    source_code = LANG_MAP.get(payload.source_lang, "en-IN")
    translated = await _sarvam_translate_one(text, source_code, target_code)
    return {"translated_text": translated}


@router.post("/translate/batch")
async def translate_batch(payload: TranslateBatchRequest):
    unique = [t.strip() for t in dict.fromkeys(payload.texts) if t and t.strip()]
    if not unique or payload.target_lang == payload.source_lang or not TRANSLATION_API_KEY:
        return {"translations": {t: t for t in unique}}

    target_code = LANG_MAP.get(payload.target_lang, "hi-IN")
    source_code = LANG_MAP.get(payload.source_lang, "en-IN")

    async def safe_one(txt: str) -> str:
        try:
            return await _sarvam_translate_one(txt, source_code, target_code)
        except Exception:
            return txt

    results = await asyncio.gather(*(safe_one(t) for t in unique[:30]))
    return {"translations": dict(zip(unique[:30], results))}
