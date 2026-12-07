from typing import Optional
from pydantic import BaseModel, Field


class ModelHeadResult(BaseModel):
    label: str
    display_name: str
    confidence: float = Field(ge=0.0, le=1.0)
    is_ood: bool = False
    requires_confirmation: bool = False


class DiagnosisResponse(BaseModel):
    disease: str
    crop: str
    image_type: str = "unclear"
    major_part: str = "Photo focus unclear"
    primary_head: str = "disease"
    confidence: float = Field(ge=0.0, le=1.0)
    overall_status: str
    explanation: str
    advisor_summary: str
    summary_native: bool = False
    language: str = "en"
    review_required: bool = False
    review_reason: str = ""
    explanations: dict = Field(default_factory=dict)
    disease_result: ModelHeadResult
    pest_result: ModelHeadResult
    nutrient_result: ModelHeadResult
    symptoms: list[str]
    causes: list[str]
    treatment: list[str]
    prevention: list[str]
    irrigation: list[str]
    fertilizers: list[str]
    risk_notes: list[str] = []
    weather_context: dict = Field(default_factory=dict)
    soil_context: dict = Field(default_factory=dict)
    quality: dict = {}
