import os
from pathlib import Path
from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parents[2]
load_dotenv(BACKEND_DIR / ".env.local")
load_dotenv(BACKEND_DIR / ".env")

WEATHER_API_KEY = os.getenv("WEATHER_API_KEY", "").strip()
GROQ_API_KEY = os.getenv("GROQ_API_KEY", "").strip()
MARKET_API_KEY = os.getenv("MARKET_API", "").strip()
TRANSLATION_API_KEY = os.getenv("TRANSLATION_API_KEY", "").strip()
SUPABASE_URL = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
SUPABASE_PUBLISHABLE_KEY = os.getenv("SUPABASE_PUBLISHABLE_KEY", "").strip()
CLOUDINARY_CLOUD_NAME = os.getenv("CLOUDINARY_CLOUD_NAME", "").strip()
CLOUDINARY_API_KEY = os.getenv("CLOUDINARY_API_KEY", "").strip()
CLOUDINARY_API_SECRET = os.getenv("CLOUDINARY_API_SECRET", "").strip()

MODEL_PATH = os.getenv("MODEL_PATH", "").strip()
DISEASE_MODEL_PATH = os.getenv("DISEASE_MODEL_PATH", MODEL_PATH).strip()
PEST_MODEL_PATH = os.getenv("PEST_MODEL_PATH", "").strip()
NUTRIENT_MODEL_PATH = os.getenv("NUTRIENT_MODEL_PATH", "").strip()

RAW_ORIGINS = os.getenv("CORS_ORIGINS", "*").strip()
CORS_ORIGINS = ["*"] if RAW_ORIGINS == "*" else [o.strip() for o in RAW_ORIGINS.split(",") if o.strip()]

DB_PATH = os.getenv("DB_PATH", "phytosense.db").strip()
MAX_IMAGE_BYTES = 10 * 1024 * 1024  # 10 MB
WEATHER_CACHE_TTL = 3600  # 1 hour
DEFAULT_CITY_ID = os.getenv("DEFAULT_CITY_ID", "42921").strip()
