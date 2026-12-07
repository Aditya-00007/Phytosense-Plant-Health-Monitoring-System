from concurrent.futures import ThreadPoolExecutor
import logging
from pathlib import Path
import threading
from typing import Optional

import numpy as np

from app.core.config import DISEASE_MODEL_PATH, NUTRIENT_MODEL_PATH, PEST_MODEL_PATH
from app.data.tomato_kb import DISEASE_CLASSES, NUTRIENT_CLASSES, PEST_CLASSES
from app.services.validation import check_ood_entropy

logger = logging.getLogger(__name__)

MODELS_DIR = Path(__file__).resolve().parents[2] / "models"
_MODEL_LOCK = threading.Lock()
_LOADED_MODELS: dict[str, Optional[tuple[str, object]]] = {}
_HEAD_CALLERS: dict[str, object] = {}
_FUSED_KERAS_FN = None
_HEAD_CONFIG = {
    "disease": DISEASE_CLASSES,
    "pest": PEST_CLASSES,
    "nutrient": NUTRIENT_CLASSES,
}


def _discover_model_path(kind: str, configured_path: str) -> str:
    if configured_path and Path(configured_path).exists():
        return configured_path
    if MODELS_DIR.exists():
        for ext in (".keras", ".h5", ".onnx"):
            exact = MODELS_DIR / f"{kind}{ext}"
            if exact.exists():
                return str(exact)
            matches = sorted(MODELS_DIR.glob(f"*{kind}*{ext}"))
            if matches:
                return str(matches[0])
    return ""


def _load_model_file(path_str: str) -> Optional[tuple[str, object]]:
    if not path_str:
        return None
    path = Path(path_str)
    if not path.exists():
        return None

    if path.suffix.lower() == ".onnx":
        try:
            import onnxruntime as ort  # type: ignore

            return ("onnx", ort.InferenceSession(str(path), providers=["CPUExecutionProvider"]))
        except Exception as exc:
            raise RuntimeError(f"Could not load ONNX model at {path}: {exc}") from exc

    try:
        import keras  # type: ignore

        if not getattr(keras.layers.Dense, "_phytosense_patched", False):
            _orig = keras.layers.Dense.from_config.__func__
            keras.layers.Dense.from_config = classmethod(
                lambda cls, cfg: _orig(cls, {k: v for k, v in cfg.items() if k != "quantization_config"})
            )
            keras.layers.Dense._phytosense_patched = True
        return ("keras", keras.models.load_model(str(path), compile=False))
    except Exception as keras_error:
        try:
            import tensorflow as tf  # type: ignore

            return ("keras", tf.keras.models.load_model(str(path), compile=False))
        except Exception as tf_error:
            raise RuntimeError(
                f"Could not load trained model at {path}. Install the backend requirements and verify the model file. "
                f"Keras error: {keras_error}; TensorFlow error: {tf_error}"
            ) from tf_error


def _build_keras_caller(model: object):
    import tensorflow as tf  # type: ignore

    @tf.function(reduce_retracing=True)
    def _infer(x):
        return model(x, training=False)

    return _infer


def get_model(kind: str) -> Optional[tuple[str, object]]:
    if kind in _LOADED_MODELS:
        return _LOADED_MODELS[kind]
    with _MODEL_LOCK:
        if kind in _LOADED_MODELS:
            return _LOADED_MODELS[kind]
        configured = {
            "disease": DISEASE_MODEL_PATH,
            "pest": PEST_MODEL_PATH,
            "nutrient": NUTRIENT_MODEL_PATH,
        }.get(kind, "")
        resolved = _discover_model_path(kind, configured)
        loaded = _load_model_file(resolved)
        _LOADED_MODELS[kind] = loaded
        if loaded is not None and loaded[0] == "keras":
            _HEAD_CALLERS[kind] = _build_keras_caller(loaded[1])
        return loaded


def _get_fused_keras_fn():
    global _FUSED_KERAS_FN
    if _FUSED_KERAS_FN is not None:
        return _FUSED_KERAS_FN
    entries = {k: get_model(k) for k in ("disease", "pest", "nutrient")}
    if not all(e is not None and e[0] == "keras" for e in entries.values()):
        return None
    with _MODEL_LOCK:
        if _FUSED_KERAS_FN is not None:
            return _FUSED_KERAS_FN
        import tensorflow as tf  # type: ignore

        dm = entries["disease"][1]
        pm = entries["pest"][1]
        nm = entries["nutrient"][1]

        @tf.function(reduce_retracing=True)
        def _run_all(x):
            return dm(x, training=False), pm(x, training=False), nm(x, training=False)

        _FUSED_KERAS_FN = _run_all
        return _FUSED_KERAS_FN


def preload_all_models() -> dict[str, bool]:
    """Load and warm up all available models at startup so first scan avoids cold latency."""
    status = {kind: get_model(kind) is not None for kind in ("disease", "pest", "nutrient")}
    dummy = np.zeros((1, 224, 224, 3), dtype=np.float32)
    try:
        fused = _get_fused_keras_fn()
        if fused is not None:
            import tensorflow as tf  # type: ignore

            d_out, p_out, n_out = fused(tf.constant(dummy))
            _ = d_out.numpy(), p_out.numpy(), n_out.numpy()
            return status

        for kind, loaded in status.items():
            if loaded:
                _run_raw_head(kind, dummy)
    except Exception as exc:
        logger.warning("Model warmup failed: %s", exc)
    return status


def get_models_status() -> dict[str, bool]:
    return {kind: get_model(kind) is not None for kind in ("disease", "pest", "nutrient")}


def _softmax_probs(raw: np.ndarray) -> np.ndarray:
    arr = np.asarray(raw, dtype=np.float32).squeeze()
    if np.min(arr) < 0 or not np.isclose(np.sum(arr), 1.0, atol=1e-2):
        exp = np.exp(arr - np.max(arr))
        return exp / np.sum(exp)
    return arr


def _format_head_prediction(kind: str, raw_preds: np.ndarray, class_names: list[str]) -> tuple[str, float, bool]:
    probs = _softmax_probs(raw_preds)
    if probs.ndim != 1 or len(probs) != len(class_names):
        raise RuntimeError(
            f"The {kind} model returned {len(probs) if probs.ndim == 1 else probs.shape} outputs, "
            f"but {len(class_names)} class labels are configured."
        )
    is_ood, max_prob, _ = check_ood_entropy(probs)
    idx = int(np.argmax(probs))
    label = class_names[idx] if idx < len(class_names) else f"Class_{idx}"
    return label, round(max_prob, 2), is_ood


def _run_raw_head(kind: str, batch: np.ndarray) -> Optional[np.ndarray]:
    entry = get_model(kind)
    if entry is None:
        return None
    runtime, model = entry
    if runtime == "onnx":
        input_name = model.get_inputs()[0].name
        return model.run(None, {input_name: batch})[0]
    caller = _HEAD_CALLERS.get(kind)
    if caller is not None:
        import tensorflow as tf  # type: ignore

        return caller(tf.constant(batch)).numpy()
    return model(batch, training=False).numpy()


def _predict_loaded(kind: str, rgb_array: np.ndarray, class_names: list[str]) -> Optional[tuple[str, float, bool]]:
    batch = np.expand_dims(rgb_array, axis=0).astype(np.float32)
    raw = _run_raw_head(kind, batch)
    if raw is None:
        return None
    return _format_head_prediction(kind, raw, class_names)


def _fallback_disease(rgb_array: np.ndarray) -> tuple[str, float, bool]:
    r, g, b = rgb_array[:, :, 0], rgb_array[:, :, 1], rgb_array[:, :, 2]
    healthy_green = float(np.mean((g > r * 1.08) & (g > b * 1.12) & (g > 0.25)))
    yellow_halo = float(np.mean((r > 0.45) & (g > 0.40) & (b < 0.35) & (np.abs(r - g) < 0.18)))
    brown_necrosis = float(np.mean((r > g * 1.05) & (r > b * 1.15) & (r < 0.65) & (g < 0.50)))
    pale_mildew = float(np.mean((r > 0.70) & (g > 0.70) & (b > 0.65)))

    if healthy_green >= 0.45 and brown_necrosis < 0.12 and yellow_halo < 0.15:
        return "Healthy", round(min(0.95, 0.74 + healthy_green * 0.22), 2), False
    if pale_mildew >= 0.28:
        return "Powdery Mildew", round(min(0.91, 0.66 + pale_mildew * 0.35), 2), False
    if brown_necrosis >= 0.22 and yellow_halo >= 0.12:
        return "Early Blight", round(min(0.93, 0.68 + brown_necrosis * 0.35), 2), False
    if brown_necrosis >= 0.28:
        return "Late Blight", round(min(0.90, 0.64 + brown_necrosis * 0.35), 2), False
    if yellow_halo >= 0.14 or brown_necrosis >= 0.10:
        return "Septoria Leaf Spot", round(min(0.88, 0.62 + (yellow_halo + brown_necrosis) * 0.35), 2), False
    return "Leaf Blight (Unspecified)", 0.42, True


def _fallback_pest(rgb_array: np.ndarray) -> tuple[str, float, bool]:
    r, g, b = rgb_array[:, :, 0], rgb_array[:, :, 1], rgb_array[:, :, 2]
    silvery = float(np.mean((r > 0.62) & (g > 0.62) & (b > 0.58) & (np.abs(r - b) < 0.08)))
    bronzing = float(np.mean((r > 0.42) & (g > 0.28) & (g < 0.45) & (b < 0.25)))
    if silvery >= 0.22:
        return "Thrips (Unspecified)", 0.72, False
    if bronzing >= 0.24:
        return "Two-Spotted Spider Mite", 0.70, False
    return "Healthy", 0.88, False


def _fallback_nutrient(rgb_array: np.ndarray) -> tuple[str, float, bool]:
    r, g, b = rgb_array[:, :, 0], rgb_array[:, :, 1], rgb_array[:, :, 2]
    dark_green = float(np.mean((g > 0.22) & (g < 0.42) & (r < 0.22) & (b < 0.22)))
    pale_yellow = float(np.mean((r > 0.52) & (g > 0.50) & (b < 0.30)))
    if pale_yellow >= 0.26:
        return "Nitrogen Deficiency", 0.76, False
    if dark_green >= 0.55:
        return "Nitrogen Toxicity", 0.71, False
    return "Healthy", 0.86, False


def predict_disease(rgb_array: np.ndarray) -> tuple[str, float, bool]:
    res = _predict_loaded("disease", rgb_array, DISEASE_CLASSES)
    if res is not None:
        return res
    logger.warning("disease model unavailable; using RGB heuristic fallback")
    return _fallback_disease(rgb_array / 255.0)


def predict_pest(rgb_array: np.ndarray) -> tuple[str, float, bool]:
    res = _predict_loaded("pest", rgb_array, PEST_CLASSES)
    if res is not None:
        return res
    logger.warning("pest model unavailable; using RGB heuristic fallback")
    return _fallback_pest(rgb_array / 255.0)


def predict_nutrient(rgb_array: np.ndarray) -> tuple[str, float, bool]:
    res = _predict_loaded("nutrient", rgb_array, NUTRIENT_CLASSES)
    if res is not None:
        return res
    logger.warning("nutrient model unavailable; using RGB heuristic fallback")
    return _fallback_nutrient(rgb_array / 255.0)


def predict_all_heads(rgb_array: np.ndarray) -> tuple[tuple[str, float, bool], tuple[str, float, bool], tuple[str, float, bool]]:
    """
    Execute Disease, Pest, and Nutrient models in one fused compiled TF graph when all 3 are
    Keras models (avoiding TensorFlow multi-thread lock contention and model.predict overhead),
    or run available ONNX/heuristic heads concurrently.
    """
    fused = _get_fused_keras_fn()
    if fused is not None:
        import tensorflow as tf  # type: ignore

        batch = np.expand_dims(rgb_array, axis=0).astype(np.float32)
        d_raw, p_raw, n_raw = fused(tf.constant(batch))
        return (
            _format_head_prediction("disease", d_raw.numpy(), DISEASE_CLASSES),
            _format_head_prediction("pest", p_raw.numpy(), PEST_CLASSES),
            _format_head_prediction("nutrient", n_raw.numpy(), NUTRIENT_CLASSES),
        )

    # Mixed ONNX / fallback path: run heads in parallel threads safely.
    with ThreadPoolExecutor(max_workers=3) as pool:
        d_fut = pool.submit(predict_disease, rgb_array)
        p_fut = pool.submit(predict_pest, rgb_array)
        n_fut = pool.submit(predict_nutrient, rgb_array)
        return d_fut.result(), p_fut.result(), n_fut.result()
