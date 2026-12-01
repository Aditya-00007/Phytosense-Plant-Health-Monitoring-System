from fastapi import APIRouter, Query

from app.schemas.soil import SoilProfileCreate, SoilProfileOut
from app.services.soil_service import create_soil_profile, list_soil_profiles, resolve_implicit_soil

router = APIRouter(prefix="/soil", tags=["soil"])


@router.get("/profiles", response_model=list[SoilProfileOut])
def get_profiles(user_id: str = Query("default")):
    return list_soil_profiles(user_id=user_id)


@router.post("/profiles", response_model=SoilProfileOut)
def save_profile(payload: SoilProfileCreate):
    return create_soil_profile(payload)


@router.get("/implicit")
def implicit_soil(location: str = Query("")):
    return resolve_implicit_soil(location)
