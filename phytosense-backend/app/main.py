import asyncio
from contextlib import asynccontextmanager
import logging
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import CORS_ORIGINS
from app.core.database import init_db
from app.core.http_client import close_http_client, init_http_client
from app.routers.auth import router as auth_router
from app.routers.community_media import router as community_media_router
from app.routers.market import router as market_router
from app.routers.plant import router as plant_router
from app.routers.soil import router as soil_router
from app.routers.translate import router as translate_router
from app.routers.weather import router as weather_router
from app.services.model_registry import get_models_status, preload_all_models

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    init_http_client()
    status = await asyncio.to_thread(preload_all_models)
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

app.include_router(auth_router)
app.include_router(community_media_router)
app.include_router(plant_router)
app.include_router(soil_router)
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
