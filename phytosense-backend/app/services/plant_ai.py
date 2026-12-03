import asyncio
from datetime import datetime
import logging
import time
from typing import Optional

from fastapi import HTTPException

from app.core.database import get_conn
from app.schemas.plant import DiagnosisResponse, ModelHeadResult
from app.services.advisory import generate_explainable_advisory, retrieve_plant_kb
from app.services.heuristics import analyze_context
from app.services.model_registry import predict_all_heads
from app.services.soil_service import get_soil_profile_by_id, resolve_implicit_soil
from app.services.validation import validate_and_preprocess, verify_tomato_subject
from app.services.weather_service import get_current_weather

logger = logging.getLogger(__name__)

CRITICAL_DISEASES = {"Late Blight", "Tomato Spotted Wilt Virus", "Tomato Yellow Leaf Virus"}


def _resolve_soil_sync(
    soil_profile_id: Optional[int],
    soil_payload: Optional[dict],
    location: Optional[str],
) -> Optional[dict]:
    if soil_profile_id is not None:
        return get_soil_profile_by_id(soil_profile_id)
    if soil_payload:
        return soil_payload
    if location:
        return resolve_implicit_soil(location)
    return None


def _select_primary_finding(
    disease: str,
    d_conf: float,
    d_ood: bool,
    pest: str,
    p_conf: float,
    p_ood: bool,
    nutrient: str,
    n_conf: float,
    n_ood: bool,
    kb: dict,
) -> tuple[str, float]:
    """
    Pick the headline issue across Disease, Pest, and Nutrient so non-disease detections
    still surface prominently when Disease is Healthy.
    """
    candidates: list[tuple[int, float, str]] = []
    if disease != "Healthy":
        priority = 3 if (disease in CRITICAL_DISEASES or not d_ood) else 1
        candidates.append((priority, d_conf, kb["display_disease"]))
    if pest != "Healthy":
        priority = 2 if not p_ood else 1
        candidates.append((priority, p_conf, kb["display_pest"]))
    if nutrient != "Healthy":
        priority = 2 if not n_ood else 1
        candidates.append((priority, n_conf, kb["display_nutrient"]))

    if not candidates:
        return "Healthy", max(d_conf, p_conf, n_conf)

    candidates.sort(key=lambda item: (item[0], item[1]), reverse=True)
    _, best_conf, best_label = candidates[0]
    return best_label, best_conf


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
    request_started = time.perf_counter()
    stage_started = request_started
    validated = validate_and_preprocess(image_bytes)
    preprocess_ms = (time.perf_counter() - stage_started) * 1000

    # Run Vision check, fused 3-model inference, weather, and soil resolution concurrently.
    stage_started = time.perf_counter()

    async def optional_weather():
        try:
            return await asyncio.wait_for(
                get_current_weather(location=location, lat=lat, lon=lon),
                timeout=1.8,
            )
        except Exception:
            return None

    tomato_subject_check, model_results, w, soil_dict = await asyncio.gather(
        verify_tomato_subject(validated.thumb_bytes),
        asyncio.to_thread(predict_all_heads, validated.rgb_array),
        optional_weather(),
        asyncio.to_thread(_resolve_soil_sync, soil_profile_id, soil_payload, location),
    )
    (disease, d_conf, d_ood), (pest, p_conf, p_ood), (nutrient, n_conf, n_ood) = model_results
    parallel_ms = (time.perf_counter() - stage_started) * 1000

    max_conf = max(d_conf, p_conf, n_conf)
    if d_ood and p_ood and n_ood and max_conf < 0.45:
        raise HTTPException(
            status_code=422,
            detail={
                "code": "LOW_CONFIDENCE",
                "message": "Prediction confidence is too low. Please check the photo and capture a clearer close-up of a Tomato leaf.",
            },
        )

    weather_dict: Optional[dict] = w.model_dump() if w is not None else None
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
    elif issues >= 2 or disease in CRITICAL_DISEASES:
        overall_status = "Critical"
    else:
        overall_status = "Attention Required"

    primary_label, primary_conf = _select_primary_finding(
        disease, d_conf, d_ood, pest, p_conf, p_ood, nutrient, n_conf, n_ood, kb
    )

    stage_started = time.perf_counter()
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
    advisory_ms = (time.perf_counter() - stage_started) * 1000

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

    logger.info(
        "crop_scan_latency_ms preprocess=%.0f parallel_vision_models_weather_soil=%.0f advisory=%.0f total=%.0f image_bytes=%d thumb_bytes=%d",
        preprocess_ms,
        parallel_ms,
        advisory_ms,
        (time.perf_counter() - request_started) * 1000,
        len(image_bytes),
        len(validated.thumb_bytes),
    )

    low_head_conf = any(
        [
            disease != "Healthy" and (d_ood or d_conf < 0.55),
            pest != "Healthy" and (p_ood or p_conf < 0.55),
            nutrient != "Healthy" and (n_ood or n_conf < 0.55),
            d_ood and p_ood and n_ood,
        ]
    )
    review_required = (not tomato_subject_check) or low_head_conf or max_conf < 0.55
    review_reason = (
        "The image could not be verified as a Tomato plant. Please confirm the crop and check the results."
        if not tomato_subject_check
        else "Confidence is low on one or more checks. Please retake a clearer photo in natural light and scan again."
        if (low_head_conf or max_conf < 0.55)
        else ""
    )

    d_cause = kb["disease_facts"].get("cause", "")
    p_cause = kb["pest_facts"].get("cause", "")
    n_cause = kb["nutrient_facts"].get("cause", "")

    return DiagnosisResponse(
        disease=primary_label,
        crop=crop or "Tomato",
        confidence=primary_conf,
        overall_status=overall_status,
        explanation=explanations["summary"],
        advisor_summary=explanations["summary"],
        language=language,
        review_required=review_required,
        review_reason=review_reason,
        explanations={
            "summary": explanations["summary"],
            "disease": {
                "text": explanations["disease"],
                "symptoms": kb["disease_facts"].get("symptoms", []),
                "causes": [d_cause] if d_cause else [],
                "actions": kb["disease_facts"].get("treatment", []),
            },
            "pest": {
                "text": explanations["pest"],
                "symptoms": kb["pest_facts"].get("symptoms", []),
                "causes": [p_cause] if p_cause else [],
                "actions": kb["pest_facts"].get("treatment", []),
            },
            "nutrient": {
                "text": explanations["nutrient"],
                "symptoms": kb["nutrient_facts"].get("symptoms", []),
                "causes": [n_cause] if n_cause else [],
                "actions": kb["nutrient_facts"].get("treatment", []),
            },
        },
        disease_result=ModelHeadResult(label=disease, display_name=kb["display_disease"], confidence=d_conf, is_ood=d_ood),
        pest_result=ModelHeadResult(label=pest, display_name=kb["display_pest"], confidence=p_conf, is_ood=p_ood),
        nutrient_result=ModelHeadResult(label=nutrient, display_name=kb["display_nutrient"], confidence=n_conf, is_ood=n_ood),
        symptoms=kb["symptoms"],
        causes=kb["causes"] or ([kb["cause"]] if kb["cause"] else []),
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
