"""Pydantic schemas for ESP32 device communication (HTTP & WebSocket)."""

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, computed_field


class ESP32TelemetryIn(BaseModel):
    """Sensor payload sent by an ESP32 node."""

    device_code: str = Field(..., min_length=2, max_length=64, examples=["esp32-node-01"])
    soil_moisture: float = Field(..., description="Độ ẩm đất (%) 0-100", examples=[38.5])
    temperature: float = Field(..., description="Nhiệt độ không khí DHT11 (°C)", examples=[29.4])
    air_humidity: float = Field(..., description="Độ ẩm không khí DHT11 (%)", examples=[65.0])
    light_intensity: float = Field(..., description="Cường độ ánh sáng (lux hoặc %)", examples=[450.0])
    soil_raw_adc: Optional[int] = Field(default=None, description="Giá trị ADC thô cảm biến đất (0-4095)")
    light_raw_adc: Optional[int] = Field(default=None, description="Giá trị ADC thô cảm biến ánh sáng (0-4095)")
    ip_address: Optional[str] = Field(default=None, max_length=45)
    firmware_version: Optional[str] = Field(default=None, max_length=40)
    fan_on: Optional[bool] = Field(default=None, description="Trạng thái thực tế của quạt từ ESP32")
    fan_intensity: Optional[int] = Field(default=None, ge=0, le=100, description="Cường độ quạt (%) 0-100")
    pump_1_on: Optional[bool] = Field(default=None, description="Trạng thái thực tế của máy bơm 1 từ ESP32")
    pump_1_intensity: Optional[int] = Field(default=None, ge=0, le=100, description="Cường độ máy bơm 1 (%) 0-100")
    pump_2_on: Optional[bool] = Field(default=None, description="Trạng thái thực tế của máy bơm nổi 12V (bơm 2) từ ESP32")
    pump_2_intensity: Optional[int] = Field(default=None, ge=0, le=100, description="Cường độ máy bơm nổi 12V (%) 0-100")
    servo_on: Optional[bool] = Field(default=None, description="Trạng thái thực tế của Servo 180° từ ESP32")
    servo_angle: Optional[int] = Field(default=None, ge=0, le=180, description="Góc quay thực tế của Servo 180° (0-180 độ)")
    servo_intensity: Optional[int] = Field(default=None, ge=0, le=100, description="Cường độ/góc quy đổi Servo 180° (%) 0-100")


class ActuatorCommandOut(BaseModel):
    """Actuator command returned to ESP32."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    actuator: Literal["pump", "pump_1", "pump_2", "grow_light", "fan", "mister", "servo"]
    action: Literal["on", "off"]
    intensity: Optional[int] = None
    duration_sec: Optional[int] = None
    source: str
    status: str
    reason: Optional[str] = None
    created_at: datetime

    @computed_field
    @property
    def pwm_duty(self) -> Optional[int]:
        if self.intensity is None:
            return None
        return round(self.intensity * 255 / 100)

    @computed_field
    @property
    def angle(self) -> Optional[int]:
        if self.actuator != "servo" or self.intensity is None:
            return None
        return round(self.intensity * 180 / 100)


class ESP32TelemetryResponse(BaseModel):
    """Response returned immediately to ESP32 after telemetry ingestion and AI evaluation."""

    reading_id: int
    device_code: str
    plant_id: Optional[int] = None
    stage_code: Optional[str] = None
    is_anomaly: bool = False
    anomaly_reason: Optional[str] = None
    ai_summary: Optional[str] = None
    commands: list[ActuatorCommandOut] = Field(default_factory=list)


class ESP32CommandAckIn(BaseModel):
    """Execution acknowledgement sent by ESP32."""

    status: Literal["acked", "failed"] = "acked"
    message: Optional[str] = Field(default=None, max_length=255)


class ESP32HeartbeatIn(BaseModel):
    """Heartbeat payload from ESP32."""

    device_code: str = Field(..., min_length=2, max_length=64)
    ip_address: Optional[str] = Field(default=None, max_length=45)
    firmware_version: Optional[str] = Field(default=None, max_length=40)
    wifi_rssi: Optional[int] = None


class DeviceRegisterIn(BaseModel):
    device_code: str = Field(..., min_length=2, max_length=64)
    name: str = Field(..., min_length=2, max_length=120)
    plant_id: Optional[int] = None
    api_key: Optional[str] = Field(default=None, min_length=6, max_length=128)
    has_camera: bool = True


class DeviceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    device_code: str
    name: str
    plant_id: Optional[int]
    ip_address: Optional[str]
    firmware_version: Optional[str]
    has_camera: bool
    is_online: bool
    last_seen_at: Optional[datetime]
    created_at: datetime
