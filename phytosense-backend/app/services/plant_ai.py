import asyncio
import logging
import time
from typing import Optional

from fastapi import HTTPException

from app.schemas.plant import DiagnosisResponse, ModelHeadResult
from app.schemas.weather import WeatherResponse
from app.services.advisory import generate_explainable_advisory, retrieve_plant_kb
from app.services.heuristics import analyze_context
from app.services.model_registry import predict_all_heads
from app.services.soil_service import resolve_implicit_soil
from app.services.validation import validate_and_preprocess, verify_tomato_subject
from app.services.weather_service import get_current_weather

logger = logging.getLogger(__name__)

CRITICAL_DISEASES = {"Late Blight", "Tomato Spotted Wilt Virus", "Tomato Yellow Leaf Virus"}


def _resolve_soil_sync(
    soil_payload: Optional[dict],
    location: Optional[str],
) -> Optional[dict]:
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
    scan_view: str = "unsure",
) -> tuple[str, float, str]:
    """Lead with a relevant head for the selected photo view, without comparing model scores."""
    candidates: dict[str, tuple[str, float]] = {}
    if disease != "Healthy":
        candidates["disease"] = (kb["display_disease"], d_conf)
    if pest != "Healthy":
        candidates["pest"] = (kb["display_pest"], p_conf)
    if nutrient != "Healthy":
        candidates["nutrient"] = (kb["display_nutrient"], n_conf)

    if not candidates:
        return "Healthy", max(d_conf, p_conf, n_conf), "disease"

    head_labels = {"disease": disease, "pest": pest, "nutrient": nutrient}
    fruit_classes = {
        "disease": {"Blossom End Rot", "Antracnose", "Early Blight", "Late Blight", "Tomato Mosaic Virus", "Tomato Spotted Wilt Virus", "Tomato Yellow Leaf Virus"},
        "pest": {"Cotton Bollworm", "Oriental Fruit Fly"},
        "nutrient": {"Fruit Cracking", "Catfaced Tomato Disorder"},
    }
    base_order = ("nutrient", "disease", "pest") if scan_view == "fruit" else ("disease", "pest", "nutrient")
    if scan_view in {"leaf", "fruit"}:
        if scan_view == "fruit":
            applicable = {head for head in candidates if head_labels[head] in fruit_classes[head]}
        else:
            leaf_exceptions = {
                "disease": {"Blossom End Rot"},
                "pest": {"Oriental Fruit Fly"},
                "nutrient": {"Fruit Cracking", "Catfaced Tomato Disorder"},
            }
            applicable = {head for head in candidates if head_labels[head] not in leaf_exceptions[head]}
        relevant_order = tuple(head for head in base_order if head in applicable)
        head_order = relevant_order + tuple(head for head in base_order if head not in applicable)
    else:
        head_order = ("disease", "pest", "nutrient")
    primary_head = next((head for head in head_order if head in candidates), head_order[0])
    best_label, best_conf = candidates[primary_head]
    return best_label, best_conf, primary_head


async def diagnose_plant(
    image_bytes: bytes,
    crop: str = "Tomato",
    lat: Optional[float] = None,
    lon: Optional[float] = None,
    location: Optional[str] = None,
    soil_payload: Optional[dict] = None,
    weather_payload: Optional[dict] = None,
    language: str = "en",
) -> DiagnosisResponse:
    request_started = time.perf_counter()
    stage_started = request_started
    validated = validate_and_preprocess(image_bytes)
    preprocess_ms = (time.perf_counter() - stage_started) * 1000

    # Run Vision check, fused 3-model inference, weather, and soil resolution concurrently.
    stage_started = time.perf_counter()

    async def optional_weather():
        if weather_payload:
            try:
                return WeatherResponse.model_validate(weather_payload)
            except Exception:
                logger.warning("Ignoring invalid cached weather context supplied by app")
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
        asyncio.to_thread(_resolve_soil_sync, soil_payload, location),
    )
    (disease, d_conf, d_ood), (pest, p_conf, p_ood), (nutrient, n_conf, n_ood) = model_results
    photo_check = tomato_subject_check or {}
    image_type = str(photo_check.get("image_type", "unclear"))
    major_part = str(photo_check.get("major_part", "Photo focus unclear"))
    view_for_routing = {
        "leaf": "leaf",
        "fruit": "fruit",
        "whole_plant": "plant",
        "mixed": "plant",
        "other": "plant",
    }.get(image_type, "unsure")
    parallel_ms = (time.perf_counter() - stage_started) * 1000

    max_conf = max(d_conf, p_conf, n_conf)
    if d_ood and p_ood and n_ood and max_conf < 0.45:
        raise HTTPException(
            status_code=422,
            detail={
                "code": "LOW_CONFIDENCE",
                "message": "Prediction confidence is too low. Please check the photo and capture a clearer close-up of the affected Tomato plant part.",
            },
        )

    weather_dict: Optional[dict] = w.model_dump() if w is not None else None
    weather_context = None
    if weather_dict:
        weather_context = {
            "location_name": weather_dict.get("location_name") or location or "",
            "condition": weather_dict.get("condition"),
            "temp": weather_dict.get("temp"),
            "humidity": weather_dict.get("humidity"),
            "rain_1h": weather_dict.get("rain_1h"),
            "wind_speed": weather_dict.get("wind_speed"),
            "et0": weather_dict.get("et0"),
        }
    soil_context = None
    if soil_dict:
        soil_context = {
            "soil_type": soil_dict.get("soil_type"),
            "moisture": soil_dict.get("moisture"),
            "sand_percent": soil_dict.get("sand_percent"),
            "ph": soil_dict.get("ph"),
            "source": "saved field profile" if soil_payload and not soil_payload.get("is_implicit") else "regional estimate",
        }
    heuristics = analyze_context(
        disease=disease,
        pest=pest,
        nutrient=nutrient,
        weather=weather_dict,
        soil=soil_dict,
    )

    kb = retrieve_plant_kb(disease, pest, nutrient)

    issues = sum(1 for x in (disease, pest, nutrient) if x != "Healthy")
    if issues == 0:
        overall_status = "Healthy"
    elif disease in CRITICAL_DISEASES and not d_ood:
        overall_status = "Critical"
    else:
        overall_status = "Attention Required"

    primary_label, primary_conf, primary_head = _select_primary_finding(
        disease, d_conf, d_ood, pest, p_conf, p_ood, nutrient, n_conf, n_ood, kb, view_for_routing
    )
    primary_facts = kb[f"{primary_head}_facts"]
    primary_kb = {
        **kb,
        "symptoms": primary_facts.get("symptoms", []),
        "causes": [primary_facts["cause"]] if primary_facts.get("cause") else [],
        "cause": primary_facts.get("cause", ""),
        "treatment": primary_facts.get("treatment", []),
        "prevention": primary_facts.get("prevention", []),
        "irrigation": primary_facts.get("irrigation", []),
        "fertilizers": primary_facts.get("fertilizers", []),
    }
    irrigation = list(dict.fromkeys(primary_kb["irrigation"] + heuristics["irrigation_notes"]))

    stage_started = time.perf_counter()
    explanations = await generate_explainable_advisory(
        crop=crop or "Tomato",
        disease=disease,
        disease_conf=d_conf,
        pest=pest,
        pest_conf=p_conf,
        nutrient=nutrient,
        nutrient_conf=n_conf,
        kb=primary_kb,
        heuristics=heuristics,
        language=language,
        primary_head=primary_head,
        context={
            "weather": weather_context,
            "soil": soil_context,
            "image_focus": {"type": image_type, "major_part": major_part},
        },
    )
    advisory_ms = (time.perf_counter() - stage_started) * 1000

    logger.info(
        "crop_scan_latency_ms preprocess=%.0f parallel_vision_models_weather_soil=%.0f advisory=%.0f total=%.0f image_bytes=%d thumb_bytes=%d",
        preprocess_ms,
        parallel_ms,
        advisory_ms,
        (time.perf_counter() - request_started) * 1000,
        len(image_bytes),
        len(validated.thumb_bytes),
    )

    primary_confidence = {"disease": d_conf, "pest": p_conf, "nutrient": n_conf}[primary_head]
    primary_ood = {"disease": d_ood, "pest": p_ood, "nutrient": n_ood}[primary_head]
    low_head_conf = primary_label != "Healthy" and (primary_ood or primary_confidence < 0.55)
    review_required = (not tomato_subject_check) or low_head_conf
    review_reason = (
        "The image could not be verified as a Tomato plant. Please confirm the crop and check the results."
        if not tomato_subject_check
        else "The primary result is uncertain. Please retake a clearer photo in natural light and scan again."
        if low_head_conf
        else ""
    )

    d_cause = kb["disease_facts"].get("cause", "")
    p_cause = kb["pest_facts"].get("cause", "")
    n_cause = kb["nutrient_facts"].get("cause", "")

    return DiagnosisResponse(
        disease=primary_label,
        crop=crop or "Tomato",
        image_type=image_type,
        major_part=major_part,
        primary_head=primary_head,
        confidence=primary_conf,
        overall_status=overall_status,
        explanation=explanations["summary"],
        advisor_summary=explanations["summary"],
        summary_native=explanations.get("summary_native", False),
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
        pest_result=ModelHeadResult(label=pest, display_name=kb["display_pest"], confidence=p_conf, is_ood=p_ood, requires_confirmation=pest in {"Spodoptera exigua", "Spodoptera litura"}),
        nutrient_result=ModelHeadResult(label=nutrient, display_name=kb["display_nutrient"], confidence=n_conf, is_ood=n_ood, requires_confirmation=nutrient in {"Fruit Cracking", "Nitrogen Toxicity", "Potassium Deficiency"}),
        symptoms=primary_kb["symptoms"],
        causes=primary_kb["causes"],
        treatment=primary_kb["treatment"],
        prevention=primary_kb["prevention"],
        irrigation=irrigation,
        fertilizers=primary_kb["fertilizers"],
        risk_notes=heuristics["risk_notes"],
        weather_context=weather_context or {},
        soil_context=soil_context or {},
        quality={
            "blur_score": validated.blur_score,
            "brightness": validated.brightness,
            "foliage_ratio": validated.foliage_ratio,
        },
    )
