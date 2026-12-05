import asyncio
from contextlib import asynccontextmanager
import logging
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import CORS_ORIGINS, DEFAULT_CITY_ID
from app.core.http_client import close_http_client, init_http_client
from app.routers.community_media import router as community_media_router
from app.routers.market import router as market_router
from app.routers.plant import router as plant_router
from app.routers.translate import router as translate_router
from app.routers.weather import router as weather_router
from app.services.model_registry import get_models_status, preload_all_models
from app.services.weather_service import get_current_weather, get_forecast, get_weather_alerts

logger = logging.getLogger(__name__)


async def _warm_default_weather() -> None:
    try:
        await get_current_weather(location="Nashik", city_id=DEFAULT_CITY_ID)
        await asyncio.gather(
            get_forecast(location="Nashik", city_id=DEFAULT_CITY_ID),
            get_weather_alerts(location="Nashik", city_id=DEFAULT_CITY_ID),
        )
        logger.info("Weather, forecast, and alert caches warmed for Nashik (city_id=%s)", DEFAULT_CITY_ID)
    except Exception:
        logger.exception("Could not warm default weather cache; weather endpoints will fetch on demand")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_http_client()
    model_task = asyncio.create_task(asyncio.to_thread(preload_all_models))
    weather_task = asyncio.create_task(_warm_default_weather())
    status, _ = await asyncio.gather(model_task, weather_task)
    logger.info("Startup models preloaded: %s", status)
    try:
        yield
    finally:
        await close_http_client()


app = FastAPI(title="PhytoSense AI Backend", version="0.4.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(community_media_router)
app.include_router(plant_router)
app.include_router(weather_router)
app.include_router(translate_router)
app.include_router(market_router)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": "phytosense-ai-backend",
        "models_loaded": get_models_status(),
    }
