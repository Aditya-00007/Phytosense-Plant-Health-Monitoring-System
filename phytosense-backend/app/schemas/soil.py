from typing import Optional
from pydantic import BaseModel, Field


class SoilProfileCreate(BaseModel):
    user_id: str = "default"
    name: str = Field(min_length=1, max_length=80)
    moisture: float = Field(50.0, ge=0.0, le=100.0)
    color_index: float = Field(0.3, ge=0.0, le=1.0)
    soil_type: Optional[str] = None
    sand_percent: float = Field(40.0, ge=0.0, le=100.0)
    soil_age_days: int = Field(30, ge=0, le=3650)
    ph: Optional[float] = Field(None, ge=3.0, le=10.5)
    compost_last_used: str = "1-3 months ago"
    location: str = ""
    is_implicit: bool = False


class SoilProfileOut(SoilProfileCreate):
    id: int
    soil_type: str
    created_at: str
