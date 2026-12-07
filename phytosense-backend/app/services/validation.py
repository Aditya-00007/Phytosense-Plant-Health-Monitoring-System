import base64
import io
import json
from dataclasses import dataclass
from typing import Optional

from fastapi import HTTPException
import numpy as np
from PIL import Image, UnidentifiedImageError

from app.core.config import GROQ_API_KEY, MAX_IMAGE_BYTES
from app.core.http_client import get_http_client

ALLOWED_FORMATS = {"JPEG", "JPG", "PNG", "WEBP"}
MIN_DIM = 128
BLUR_VARIANCE_THRESHOLD = 45.0
MIN_BRIGHTNESS = 28.0
MAX_BRIGHTNESS = 240.0
GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
GROQ_VISION_MODEL = "qwen/qwen3.8-27b"
VISION_THUMB_MAX_DIM = 384


@dataclass
class ValidatedImage:
    rgb_array: np.ndarray  # (224, 224, 3) float32 in [0, 255], as EfficientNetV2 preprocessing expects
    thumb_bytes: bytes     # <= 384px JPEG for fast Vision check
    blur_score: float
    brightness: float
    foliage_ratio: float


def _laplacian_variance(gray: np.ndarray) -> float:
    padded = np.pad(gray, 1, mode="edge")
    lap = (
        padded[:-2, 1:-1]
        + padded[2:, 1:-1]
        + padded[1:-1, :-2]
        + padded[1:-1, 2:]
        - 4.0 * padded[1:-1, 1:-1]
    )
    return float(np.var(lap))


def _reject(code: str, message: str, status_code: int = 422) -> None:
    raise HTTPException(
        status_code=status_code,
        detail={"code": code, "message": message},
    )


def _encode_vision_thumbnail(rgb_img: Image.Image) -> bytes:
    thumb = rgb_img.copy()
    thumb.thumbnail((VISION_THUMB_MAX_DIM, VISION_THUMB_MAX_DIM), Image.Resampling.BILINEAR)
    buf = io.BytesIO()
    thumb.save(buf, format="JPEG", quality=75, optimize=True)
    return buf.getvalue()


def validate_and_preprocess(image_bytes: bytes) -> ValidatedImage:
    if not image_bytes:
        _reject("EMPTY_FILE", "Uploaded image file is empty.", status_code=400)
    if len(image_bytes) > MAX_IMAGE_BYTES:
        _reject("FILE_TOO_LARGE", "Image exceeds the 10 MB limit.", status_code=413)

    try:
        with Image.open(io.BytesIO(image_bytes)) as img:
            fmt = (img.format or "").upper()
            if fmt and fmt not in ALLOWED_FORMATS:
                _reject("UNSUPPORTED_FORMAT", "Upload a valid JPG, PNG, or WEBP image.", status_code=400)
            w, h = img.size
            if w < MIN_DIM or h < MIN_DIM:
                _reject("LOW_RESOLUTION", f"Image resolution ({w}x{h}) is too small. Minimum is {MIN_DIM}x{MIN_DIM}.")
            rgb_source = img.convert("RGB")
            thumb_bytes = _encode_vision_thumbnail(rgb_source)
            rgb = rgb_source.resize((224, 224), Image.Resampling.BILINEAR)
            arr = np.asarray(rgb, dtype=np.float32)
    except HTTPException:
        raise
    except (UnidentifiedImageError, OSError):
        _reject("INVALID_IMAGE", "Could not decode image. Please upload a valid plant photo.", status_code=400)

    # The trained EfficientNetV2B0 includes preprocessing and was fed image_dataset
    # tensors in the 0..255 range. Use a normalized view only for quality heuristics.
    normalized = arr / 255.0
    gray = (0.299 * normalized[:, :, 0] + 0.587 * normalized[:, :, 1] + 0.114 * normalized[:, :, 2]) * 255.0
    brightness = float(np.mean(gray))
    if brightness < MIN_BRIGHTNESS:
        _reject("POOR_LIGHTING", "Image is too dark. Retake the photo in bright, natural light.")
    if brightness > MAX_BRIGHTNESS:
        _reject("POOR_LIGHTING", "Image is overexposed. Avoid harsh glare and retake the photo.")

    blur_score = _laplacian_variance(gray)
    if blur_score < BLUR_VARIANCE_THRESHOLD:
        _reject("BLURRY_IMAGE", "Image appears blurry. Hold the camera steady and focus on the affected plant part.")

    r, g, b = normalized[:, :, 0], normalized[:, :, 1], normalized[:, :, 2]
    green_leaf = (g > r * 1.03) & (g > b * 1.05) & (g > 0.16)
    yellow_chlorosis = (r > 0.35) & (g > 0.32) & (b < 0.35) & (np.abs(r - g) < 0.22)
    brown_lesion = (r > g * 1.04) & (r > b * 1.15) & (r < 0.65) & (g < 0.52)
    foliage_ratio = float(np.mean(green_leaf | yellow_chlorosis | brown_lesion))
    red_tomato = (r > 0.30) & (r > g * 1.12) & (r > b * 1.12) & (g > 0.08)
    tomato_subject_ratio = max(foliage_ratio, float(np.mean(red_tomato)))

    if tomato_subject_ratio < 0.08:
        _reject(
            "NOT_A_PLANT",
            "No clear plant or tomato fruit was detected. Please upload a clear Tomato plant photo.",
        )

    return ValidatedImage(
        rgb_array=arr,
        thumb_bytes=thumb_bytes,
        blur_score=round(blur_score, 1),
        brightness=round(brightness, 1),
        foliage_ratio=round(tomato_subject_ratio, 3),
    )


async def verify_tomato_subject(image_bytes: bytes) -> Optional[dict]:
    """
    Use Groq Vision to reject non-plant images and unsupported crops when available.
    Uses a compact <=384px JPEG thumbnail to avoid multi-MB base64 uploads.
    """
    if not GROQ_API_KEY:
        return None
    try:
        payload_bytes = image_bytes
        image_mime = "image/jpeg"
        if len(image_bytes) > 120_000:
            with Image.open(io.BytesIO(image_bytes)) as source:
                image_format = (source.format or "").upper()
                if image_format and image_format not in ALLOWED_FORMATS:
                    _reject("UNSUPPORTED_FORMAT", "Upload a valid JPG, PNG, or WEBP image.", status_code=400)
                payload_bytes = _encode_vision_thumbnail(source.convert("RGB"))
        else:
            with Image.open(io.BytesIO(image_bytes)) as source:
                image_format = (source.format or "").upper()
                image_mime = {"JPEG": "image/jpeg", "JPG": "image/jpeg", "PNG": "image/png", "WEBP": "image/webp"}.get(
                    image_format, "image/jpeg"
                )

        b64 = base64.b64encode(payload_bytes).decode("ascii")
        client = get_http_client()
        resp = await client.post(
            GROQ_URL,
            timeout=4.0,
            headers={"Authorization": f"Bearer {GROQ_API_KEY}", "Content-Type": "application/json"},
            json={
                "model": GROQ_VISION_MODEL,
                "messages": [
                    {
                        "role": "user",
                        "content": [
                            {
                                "type": "text",
                                "text": (
                                    "Inspect the main subject in this image. Return strict JSON with keys: "
                                    "is_plant (bool), is_tomato_plant_or_fruit (bool), "
                                    "image_type (one of: leaf, fruit, whole_plant, mixed, other, non_tomato, unclear), "
                                    "major_part (short plain label such as Tomato leaf, Tomato fruit, whole Tomato plant, "
                                    "Tomato flower/stem, other plant, animal, or object), "
                                    "subject (short label). A close-up of a Tomato leaf is leaf; a Tomato fruit is fruit; "
                                    "most of an entire Tomato plant is whole_plant; multiple plant parts together are mixed. "
                                    "Set is_tomato_plant_or_fruit true for any Tomato leaf, fruit, or Tomato plant part, even when no fruit is visible. "
                                    "Set it false for other crops, even if they are plants. "
                                    "If the subject or part is unclear, use unclear and do not guess."
                                ),
                            },
                            {"type": "image_url", "image_url": {"url": f"data:{image_mime};base64,{b64}"}},
                        ],
                    }
                ],
                "temperature": 0.0,
                "max_tokens": 80,
                "response_format": {"type": "json_object"},
            },
        )
        if resp.status_code != 200:
            return None
        try:
            parsed = json.loads(resp.json()["choices"][0]["message"]["content"])
        except (KeyError, IndexError, TypeError, json.JSONDecodeError):
            return None
        if not isinstance(parsed, dict):
            return None
        subject = str(parsed.get("subject", "unknown object"))
        if parsed.get("is_plant") is False:
            _reject("NOT_A_PLANT", f"Detected '{subject}', not a plant. Please upload a clear Tomato plant or fruit photo.")
        if parsed.get("is_tomato_plant_or_fruit") is False:
            _reject(
                "UNSUPPORTED_PLANT",
                f"Detected '{subject}'. This model only supports Tomato plants; please upload a Tomato leaf or fruit photo.",
            )
        if parsed.get("is_plant") is not True or parsed.get("is_tomato_plant_or_fruit") is not True:
            return None
        allowed_image_types = {"leaf", "fruit", "whole_plant", "mixed", "other", "unclear"}
        image_type = str(parsed.get("image_type", "unclear")).strip().lower()
        parsed["image_type"] = image_type if image_type in allowed_image_types else "unclear"
        parsed["major_part"] = str(parsed.get("major_part") or subject or "Photo focus unclear")[:80]
        return parsed
    except HTTPException:
        raise
    except Exception:
        return None


def check_ood_entropy(probs: np.ndarray, max_prob_min: float = 0.45, max_norm_entropy: float = 0.72) -> tuple[bool, float, float]:
    clipped = np.clip(probs, 1e-8, 1.0)
    entropy = float(-np.sum(clipped * np.log(clipped)))
    norm_entropy = entropy / float(np.log(len(probs))) if len(probs) > 1 else 0.0
    max_prob = float(np.max(clipped))
    is_ood = max_prob < max_prob_min or norm_entropy > max_norm_entropy
    return is_ood, round(max_prob, 3), round(entropy, 3)
