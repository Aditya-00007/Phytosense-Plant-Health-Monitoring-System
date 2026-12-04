from fastapi import APIRouter, Query

from app.services.soil_service import resolve_implicit_soil

router = APIRouter(prefix="/soil", tags=["soil"])


@router.get("/implicit")
def get_implicit_soil(location: str = Query("")):
    return resolve_implicit_soil(location)
