"""Pydantic schemas for AI vision analysis and care decision modules."""

from datetime import datetime
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field


class VisionAnalysisOut(BaseModel):
    """Result from the camera vision AI module."""

    capture_id: Optional[int] = None
    image_path: str
    image_url: str
    camera_source: str = "usb_external"
    camera_index: Optional[int] = None
    predicted_stage: str
    stage_confidence: float
    health_status: str
    health_score: float
    green_ratio: float
    yellow_ratio: float
    brown_ratio: float
    canopy_coverage: float
    backend_engine: str
    stage_detections: list[str] = Field(default_factory=list)
    health_detections: list[str] = Field(default_factory=list)
    ai_summary: str


class UsbCameraDeviceOut(BaseModel):
    """Detected external USB camera device (index >= 1; built-in index 0 excluded)."""

    camera_index: int
    name: str
    width: int
    height: int
    backend: str


class CameraCaptureOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    device_id: int
    plant_id: Optional[int]
    image_path: str
    predicted_stage: Optional[str]
    stage_confidence: Optional[float]
    health_status: Optional[str]
    health_score: Optional[float]
    green_ratio: Optional[float]
    yellow_ratio: Optional[float]
    brown_ratio: Optional[float]
    ai_summary: Optional[str]
    captured_at: datetime


class CarePredictionRequest(BaseModel):
    """Manual AI prediction test payload."""

    plant_id: int
    soil_moisture: float = Field(..., ge=0, le=100)
    temperature: float = Field(..., ge=-20, le=80)
    air_humidity: float = Field(..., ge=0, le=100)
    light_intensity: float = Field(..., ge=0)
    plant_health_score: float = Field(default=85.0, ge=0, le=100)


class CareDecisionOut(BaseModel):
    """Unified output from the AI Care Predictor."""

    stage_code: str
    should_water: bool
    recommended_pump_sec: int
    should_turn_on_light: bool
    should_turn_on_fan: bool
    should_turn_on_mister: bool
    confidence: float
    model_version: str
    reasoning: str


class AIPredictionRecordOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    plant_id: int
    sensor_reading_id: Optional[int]
    capture_id: Optional[int]
    stage_code: str
    should_water: bool
    recommended_pump_sec: int
    should_turn_on_light: bool
    should_turn_on_fan: bool
    should_turn_on_mister: bool
    confidence: float
    model_version: str
    reasoning: Optional[str]
    created_at: datetime


class AILatestVisionOut(BaseModel):
    """Latest Vision AI summary embedded in AI realtime monitoring."""

    capture_id: Optional[int] = None
    image_url: Optional[str] = None
    predicted_stage: Optional[str] = None
    stage_confidence: Optional[float] = None
    health_status: Optional[str] = None
    health_score: Optional[float] = None
    green_ratio: Optional[float] = None
    yellow_ratio: Optional[float] = None
    brown_ratio: Optional[float] = None
    ai_summary: Optional[str] = None
    captured_at: Optional[datetime] = None


class AILatestCareOut(BaseModel):
    """Latest ML Care AI decision embedded in AI realtime monitoring."""

    prediction_id: Optional[int] = None
    stage_code: Optional[str] = None
    should_water: bool = False
    recommended_pump_sec: int = 0
    should_turn_on_fan: bool = False
    should_turn_on_light: bool = False
    should_turn_on_mister: bool = False
    confidence: float = 0.0
    model_version: Optional[str] = None
    reasoning: Optional[str] = None
    created_at: Optional[datetime] = None


class AIEnvironmentSummaryOut(BaseModel):
    """Latest environment metrics & anomaly status evaluated by AI."""

    temperature: Optional[float] = None
    air_humidity: Optional[float] = None
    light_intensity: Optional[float] = None
    soil_moisture: Optional[float] = None
    is_anomaly: bool = False
    anomaly_reason: Optional[str] = None
    recorded_at: Optional[datetime] = None
    age_seconds: Optional[float] = None


class AIMonitoringRealtimeOut(BaseModel):
    """Unified real-time AI monitoring snapshot (ML Care AI + Anomaly AI + Vision AI)."""

    device_code: str
    is_online: bool
    plant_id: Optional[int] = None
    plant_name: Optional[str] = None
    care_mode: Optional[str] = None
    stage_code: Optional[str] = None
    stage_name: Optional[str] = None
    overall_status: str = Field(..., description="optimal | attention | critical")
    overall_score: float = Field(..., ge=0, le=100)
    ai_headline: str
    environment: AIEnvironmentSummaryOut
    care_ai: AILatestCareOut
    vision_ai: AILatestVisionOut
    models_loaded: list[str] = Field(default_factory=list)
    recommendations: list[str] = Field(default_factory=list)
    server_time: datetime
