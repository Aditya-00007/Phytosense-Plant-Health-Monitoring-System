import json
from typing import Optional

from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from app.schemas.plant import DiagnosisResponse
from app.services.plant_ai import diagnose_plant

router = APIRouter(tags=["plant"])

ALLOWED_TYPES = {"image/jpeg", "image/jpg", "image/png", "image/webp"}


@router.post("/predict", response_model=DiagnosisResponse)
async def predict_plant(
    image: UploadFile = File(...),
    crop: str = Form("Tomato"),
    lat: Optional[float] = Form(None),
    lon: Optional[float] = Form(None),
    location: Optional[str] = Form(None),
    plant_age: Optional[str] = Form(None),
    soil_json: Optional[str] = Form(None),
    weather_json: Optional[str] = Form(None),
    language: str = Form("en"),
):
    if image.content_type and image.content_type.lower() not in ALLOWED_TYPES:
        raise HTTPException(
            status_code=400,
            detail={"code": "UNSUPPORTED_FORMAT", "message": "Unsupported image type. Upload JPG, PNG, or WEBP."},
        )

    data = await image.read()
    soil_payload = None
    weather_payload = None
    if soil_json:
        try:
            parsed = json.loads(soil_json)
            if isinstance(parsed, dict):
                soil_payload = parsed
        except json.JSONDecodeError:
            soil_payload = None
    if weather_json:
        try:
            parsed = json.loads(weather_json)
            if isinstance(parsed, dict):
                weather_payload = parsed
        except json.JSONDecodeError:
            weather_payload = None

    return await diagnose_plant(
        image_bytes=data,
        crop=crop.strip() or "Tomato",
        lat=lat,
        lon=lon,
        location=location,
        plant_age=plant_age,
        soil_payload=soil_payload,
        weather_payload=weather_payload,
        language=language.strip() or "en",
    )
