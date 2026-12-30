"""Pydantic schemas for plant species, growth stages, and plants."""

from datetime import date, datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field


class GrowthStageCreate(BaseModel):
    stage_code: str = Field(..., max_length=50)
    stage_name: str = Field(..., max_length=120)
    stage_order: int = 1
    min_day: int = 0
    max_day: Optional[int] = None
    soil_moisture_min: float
    soil_moisture_max: float
    temp_min: float
    temp_max: float
    air_humidity_min: float
    air_humidity_max: float
    light_min: float
    light_max: float
    default_pump_duration_sec: int = 8
    care_notes: Optional[str] = None


class GrowthStageOut(GrowthStageCreate):
    model_config = ConfigDict(from_attributes=True)

    id: int
    species_id: int


class PlantSpeciesCreate(BaseModel):
    code: str = Field(..., max_length=64)
    name: str = Field(..., max_length=120)
    scientific_name: Optional[str] = Field(default=None, max_length=150)
    description: Optional[str] = None
    stages: list[GrowthStageCreate] = Field(default_factory=list)


class PlantSpeciesOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    code: str
    name: str
    scientific_name: Optional[str]
    description: Optional[str]
    created_at: datetime
    stages: list[GrowthStageOut] = Field(default_factory=list)


class PlantCreate(BaseModel):
    name: str = Field(..., max_length=120)
    species_id: int
    current_stage_id: Optional[int] = None
    planted_at: date
    care_mode: Literal["auto_ai", "manual", "schedule"] = "auto_ai"
    location: Optional[str] = Field(default=None, max_length=120)
    notes: Optional[str] = None


class PlantUpdate(BaseModel):
    name: Optional[str] = Field(default=None, max_length=120)
    current_stage_id: Optional[int] = None
    care_mode: Optional[Literal["auto_ai", "manual", "schedule"]] = None
    location: Optional[str] = Field(default=None, max_length=120)
    notes: Optional[str] = None


class PlantOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    species_id: int
    current_stage_id: Optional[int]
    planted_at: date
    care_mode: str
    location: Optional[str]
    notes: Optional[str]
    created_at: datetime
    updated_at: datetime
    current_stage: Optional[GrowthStageOut] = None
