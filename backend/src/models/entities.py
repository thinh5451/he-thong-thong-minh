"""SQLAlchemy ORM models mapping the MySQL database schema."""

from datetime import date, datetime, timezone
from typing import Optional

from sqlalchemy import (
    BigInteger,
    Boolean,
    Date,
    DateTime,
    Enum,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from src.core.database import Base


def utcnow() -> datetime:
    """Return a naive UTC timestamp compatible with MySQL DATETIME."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


class PlantSpecies(Base):
    __tablename__ = "plant_species"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    code: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    scientific_name: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)

    stages: Mapped[list["GrowthStage"]] = relationship(
        back_populates="species", cascade="all, delete-orphan", order_by="GrowthStage.stage_order"
    )
    plants: Mapped[list["Plant"]] = relationship(back_populates="species")


class GrowthStage(Base):
    __tablename__ = "growth_stages"
    __table_args__ = (UniqueConstraint("species_id", "stage_code", name="uq_species_stage"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    species_id: Mapped[int] = mapped_column(ForeignKey("plant_species.id", ondelete="CASCADE"), nullable=False)
    stage_code: Mapped[str] = mapped_column(String(50), nullable=False)
    stage_name: Mapped[str] = mapped_column(String(120), nullable=False)
    stage_order: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    min_day: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    max_day: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)

    soil_moisture_min: Mapped[float] = mapped_column(Float, nullable=False)
    soil_moisture_max: Mapped[float] = mapped_column(Float, nullable=False)
    temp_min: Mapped[float] = mapped_column(Float, nullable=False)
    temp_max: Mapped[float] = mapped_column(Float, nullable=False)
    air_humidity_min: Mapped[float] = mapped_column(Float, nullable=False)
    air_humidity_max: Mapped[float] = mapped_column(Float, nullable=False)
    light_min: Mapped[float] = mapped_column(Float, nullable=False)
    light_max: Mapped[float] = mapped_column(Float, nullable=False)

    default_pump_duration_sec: Mapped[int] = mapped_column(Integer, default=8, nullable=False)
    care_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    species: Mapped["PlantSpecies"] = relationship(back_populates="stages")


class Plant(Base):
    __tablename__ = "plants"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    species_id: Mapped[int] = mapped_column(ForeignKey("plant_species.id"), nullable=False)
    current_stage_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("growth_stages.id", ondelete="SET NULL"), nullable=True
    )
    planted_at: Mapped[date] = mapped_column(Date, nullable=False)
    care_mode: Mapped[str] = mapped_column(
        Enum("auto_ai", "manual", "schedule", name="care_mode_enum"),
        default="auto_ai",
        nullable=False,
    )
    location: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow, nullable=False)

    species: Mapped["PlantSpecies"] = relationship(back_populates="plants")
    current_stage: Mapped[Optional["GrowthStage"]] = relationship()
    devices: Mapped[list["Device"]] = relationship(back_populates="plant")


class Device(Base):
    __tablename__ = "devices"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    device_code: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    plant_id: Mapped[Optional[int]] = mapped_column(ForeignKey("plants.id", ondelete="SET NULL"), nullable=True)
    api_key: Mapped[str] = mapped_column(String(128), nullable=False)
    ip_address: Mapped[Optional[str]] = mapped_column(String(45), nullable=True)
    firmware_version: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    has_camera: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_online: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    last_seen_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)

    plant: Mapped[Optional["Plant"]] = relationship(back_populates="devices")


class SensorReading(Base):
    __tablename__ = "sensor_readings"
    __table_args__ = (
        Index("idx_sensor_device_time", "device_id", "recorded_at"),
        Index("idx_sensor_plant_time", "plant_id", "recorded_at"),
    )

    id: Mapped[int] = mapped_column(Integer().with_variant(BigInteger, "mysql"), primary_key=True, autoincrement=True)
    device_id: Mapped[int] = mapped_column(ForeignKey("devices.id", ondelete="CASCADE"), nullable=False)
    plant_id: Mapped[Optional[int]] = mapped_column(ForeignKey("plants.id", ondelete="SET NULL"), nullable=True)
    soil_moisture: Mapped[float] = mapped_column(Float, nullable=False)
    temperature: Mapped[float] = mapped_column(Float, nullable=False)
    air_humidity: Mapped[float] = mapped_column(Float, nullable=False)
    light_intensity: Mapped[float] = mapped_column(Float, nullable=False)
    soil_raw_adc: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    light_raw_adc: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    is_anomaly: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    anomaly_reason: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    recorded_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)


class CameraCapture(Base):
    __tablename__ = "camera_captures"
    __table_args__ = (Index("idx_capture_plant_time", "plant_id", "captured_at"),)

    id: Mapped[int] = mapped_column(Integer().with_variant(BigInteger, "mysql"), primary_key=True, autoincrement=True)
    device_id: Mapped[int] = mapped_column(ForeignKey("devices.id", ondelete="CASCADE"), nullable=False)
    plant_id: Mapped[Optional[int]] = mapped_column(ForeignKey("plants.id", ondelete="SET NULL"), nullable=True)
    image_path: Mapped[str] = mapped_column(String(255), nullable=False)
    predicted_stage: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    stage_confidence: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    health_status: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    health_score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    green_ratio: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    yellow_ratio: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    brown_ratio: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    ai_summary: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    captured_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)


class AIPrediction(Base):
    __tablename__ = "ai_predictions"
    __table_args__ = (Index("idx_pred_plant_time", "plant_id", "created_at"),)

    id: Mapped[int] = mapped_column(Integer().with_variant(BigInteger, "mysql"), primary_key=True, autoincrement=True)
    plant_id: Mapped[int] = mapped_column(ForeignKey("plants.id", ondelete="CASCADE"), nullable=False)
    sensor_reading_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("sensor_readings.id", ondelete="SET NULL"), nullable=True
    )
    capture_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("camera_captures.id", ondelete="SET NULL"), nullable=True
    )
    stage_code: Mapped[str] = mapped_column(String(50), nullable=False)
    should_water: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    recommended_pump_sec: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    should_turn_on_light: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    should_turn_on_fan: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    should_turn_on_mister: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    confidence: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    model_version: Mapped[str] = mapped_column(String(64), nullable=False)
    reasoning: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)


class ControlCommand(Base):
    __tablename__ = "control_commands"
    __table_args__ = (Index("idx_cmd_device_status", "device_id", "status", "created_at"),)

    id: Mapped[int] = mapped_column(Integer().with_variant(BigInteger, "mysql"), primary_key=True, autoincrement=True)
    device_id: Mapped[int] = mapped_column(ForeignKey("devices.id", ondelete="CASCADE"), nullable=False)
    plant_id: Mapped[Optional[int]] = mapped_column(ForeignKey("plants.id", ondelete="SET NULL"), nullable=True)
    prediction_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("ai_predictions.id", ondelete="SET NULL"), nullable=True
    )
    source: Mapped[str] = mapped_column(
        Enum("ai_auto", "manual", "schedule", name="cmd_source_enum"),
        default="ai_auto",
        nullable=False,
    )
    actuator: Mapped[str] = mapped_column(
        Enum("pump", "pump_1", "pump_2", "grow_light", "fan", "mister", "servo", name="cmd_actuator_enum"),
        nullable=False,
    )
    action: Mapped[str] = mapped_column(Enum("on", "off", name="cmd_action_enum"), nullable=False)
    intensity: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    duration_sec: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    status: Mapped[str] = mapped_column(
        Enum("pending", "sent", "acked", "failed", "expired", name="cmd_status_enum"),
        default="pending",
        nullable=False,
    )
    reason: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    ack_message: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)
    acked_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)


class CareLog(Base):
    __tablename__ = "care_logs"
    __table_args__ = (Index("idx_log_plant_time", "plant_id", "created_at"),)

    id: Mapped[int] = mapped_column(Integer().with_variant(BigInteger, "mysql"), primary_key=True, autoincrement=True)
    plant_id: Mapped[int] = mapped_column(ForeignKey("plants.id", ondelete="CASCADE"), nullable=False)
    event_type: Mapped[str] = mapped_column(String(64), nullable=False)
    severity: Mapped[str] = mapped_column(
        Enum("info", "warning", "critical", name="log_severity_enum"),
        default="info",
        nullable=False,
    )
    message: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)


class ActuatorState(Base):
    __tablename__ = "actuator_states"
    __table_args__ = (UniqueConstraint("device_id", "actuator", name="uq_device_actuator"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    device_id: Mapped[int] = mapped_column(ForeignKey("devices.id", ondelete="CASCADE"), nullable=False)
    actuator: Mapped[str] = mapped_column(String(32), nullable=False)
    is_on: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    intensity: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    pwm_duty: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    duration_sec: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    auto_off_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    manual_override_until: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    source: Mapped[str] = mapped_column(String(32), default="default", nullable=False)
    last_command_id: Mapped[Optional[int]] = mapped_column(
        Integer().with_variant(BigInteger, "mysql"), nullable=True
    )
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow, nullable=False)
