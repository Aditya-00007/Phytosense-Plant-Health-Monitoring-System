import asyncio
from datetime import datetime
from typing import Optional

from fastapi import HTTPException

from app.core.database import get_conn
from app.schemas.plant import DiagnosisResponse, ModelHeadResult
from app.services.advisory import generate_explainable_advisory, retrieve_plant_kb
from app.services.heuristics import analyze_context
from app.services.model_registry import predict_disease, predict_nutrient, predict_pest
from app.services.soil_service import get_soil_profile_by_id, resolve_implicit_soil
from app.services.validation import validate_and_preprocess, verify_tomato_subject
from app.services.weather_service import get_current_weather


async def diagnose_plant(
    image_bytes: bytes,
    crop: str = "Tomato",
    lat: Optional[float] = None,
    lon: Optional[float] = None,
    location: Optional[str] = None,
    plant_age: Optional[str] = None,
    soil_profile_id: Optional[int] = None,
    soil_payload: Optional[dict] = None,
    language: str = "en",
) -> DiagnosisResponse:
    validated = validate_and_preprocess(image_bytes)
    tomato_subject_check = await verify_tomato_subject(image_bytes)

    # Run all 3 Keras / baseline models in parallel.
    (disease, d_conf, d_ood), (pest, p_conf, p_ood), (nutrient, n_conf, n_ood) = await asyncio.gather(
        asyncio.to_thread(predict_disease, validated.rgb_array),
        asyncio.to_thread(predict_pest, validated.rgb_array),
        asyncio.to_thread(predict_nutrient, validated.rgb_array),
    )

    if d_ood and p_ood and n_ood:
        raise HTTPException(
            status_code=422,
            detail={
                "code": "UNSUPPORTED_PLANT",
                "message": "Image does not match supported Tomato crop classes with sufficient confidence.",
            },
        )

    # Resolve optional weather context (best-effort; never blocks diagnosis).
    weather_dict: Optional[dict] = None
    try:
        w = await get_current_weather(location=location, lat=lat, lon=lon)
        weather_dict = w.model_dump()
    except Exception:
        weather_dict = None

    # Resolve optional soil context (saved profile -> explicit payload -> implicit location fallback).
    soil_dict: Optional[dict] = None
    if soil_profile_id is not None:
        soil_dict = get_soil_profile_by_id(soil_profile_id)
    elif soil_payload:
        soil_dict = soil_payload
    elif location:
        soil_dict = resolve_implicit_soil(location)

    heuristics = analyze_context(
        disease=disease,
        pest=pest,
        nutrient=nutrient,
        weather=weather_dict,
        soil=soil_dict,
        plant_age=plant_age,
    )

    kb = retrieve_plant_kb(disease, pest, nutrient)
    irrigation = list(dict.fromkeys(kb["irrigation"] + heuristics["irrigation_notes"]))

    issues = sum(1 for x in (disease, pest, nutrient) if x != "Healthy")
    if issues == 0:
        overall_status = "Healthy"
    elif issues >= 2 or disease in {"Late Blight", "Tomato Spotted Wilt Virus", "Tomato Yellow Leaf Virus"}:
        overall_status = "Critical"
    else:
        overall_status = "Attention Required"

    explanations = await generate_explainable_advisory(
        crop=crop or "Tomato",
        disease=disease,
        disease_conf=d_conf,
        pest=pest,
        pest_conf=p_conf,
        nutrient=nutrient,
        nutrient_conf=n_conf,
        kb=kb,
        heuristics=heuristics,
        language=language,
    )

    try:
        with get_conn() as conn:
            conn.execute(
                """
                INSERT INTO scan_history (crop, disease, pest, nutrient, overall_status, soil_profile_id, language, summary, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (crop, disease, pest, nutrient, overall_status, soil_profile_id, language, explanations["summary"], datetime.utcnow().isoformat()),
            )
    except Exception:
        pass

    review_required = any((not tomato_subject_check, d_ood, p_ood, n_ood, d_conf < 0.60, p_conf < 0.60, n_conf < 0.60))
    review_reason = (
        "The image could not be verified as a Tomato plant. Please confirm the crop and check the results."
        if not tomato_subject_check
        else "One or more results are uncertain. Please check the photo and scan again."
        if any((d_ood, p_ood, n_ood, d_conf < 0.60, p_conf < 0.60, n_conf < 0.60))
        else ""
    )

    return DiagnosisResponse(
        disease=kb["display_disease"] if disease != "Healthy" else "Healthy",
        crop=crop or "Tomato",
        confidence=d_conf,
        overall_status=overall_status,
        explanation=explanations["summary"],
        advisor_summary=explanations["summary"],
        language=language,
        review_required=review_required,
        review_reason=review_reason,
        explanations={
            "summary": explanations["summary"],
            "disease": {"text": explanations["disease"], "symptoms": kb["disease_facts"].get("symptoms", []), "causes": [kb["disease_facts"].get("cause", "")] if kb["disease_facts"].get("cause") else [], "actions": kb["disease_facts"].get("treatment", [])},
            "pest": {"text": explanations["pest"], "symptoms": kb["pest_facts"].get("symptoms", []), "causes": [kb["pest_facts"].get("cause", "")] if kb["pest_facts"].get("cause") else [], "actions": kb["pest_facts"].get("treatment", [])},
            "nutrient": {"text": explanations["nutrient"], "symptoms": kb["nutrient_facts"].get("symptoms", []), "causes": [kb["nutrient_facts"].get("cause", "")] if kb["nutrient_facts"].get("cause") else [], "actions": kb["nutrient_facts"].get("treatment", [])},
        },
        disease_result=ModelHeadResult(label=disease, display_name=kb["display_disease"], confidence=d_conf, is_ood=d_ood),
        pest_result=ModelHeadResult(label=pest, display_name=kb["display_pest"], confidence=p_conf, is_ood=p_ood),
        nutrient_result=ModelHeadResult(label=nutrient, display_name=kb["display_nutrient"], confidence=n_conf, is_ood=n_ood),
        symptoms=kb["symptoms"],
        causes=[kb["cause"]] if kb["cause"] else [],
        treatment=kb["treatment"],
        prevention=kb["prevention"],
        irrigation=irrigation,
        fertilizers=kb["fertilizers"],
        risk_notes=heuristics["risk_notes"],
        quality={
            "blur_score": validated.blur_score,
            "brightness": validated.brightness,
            "foliage_ratio": validated.foliage_ratio,
        },
    )
