"""Pydantic schemas for sensor readings and actuator action history."""

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator


class SensorReadingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    device_id: int
    plant_id: Optional[int]
    soil_moisture: float
    temperature: float
    air_humidity: float
    light_intensity: float
    soil_raw_adc: Optional[int]
    light_raw_adc: Optional[int]
    is_anomaly: bool
    anomaly_reason: Optional[str]
    recorded_at: datetime


class SensorLatestOut(BaseModel):
    """Latest sensor reading enriched with plant & growth stage info for the Web UI."""

    reading: Optional[SensorReadingOut] = None
    device_code: str
    is_online: bool
    plant_id: Optional[int] = None
    plant_name: Optional[str] = None
    stage_code: Optional[str] = None
    stage_name: Optional[str] = None


class MetricRangeOut(BaseModel):
    """Optimal min/max range and unit for an environmental metric."""

    min: float
    max: float
    unit: str


class EnvironmentOptimalRangesOut(BaseModel):
    """Stage-specific optimal environmental thresholds for the monitored plant."""

    temperature: MetricRangeOut
    air_humidity: MetricRangeOut
    light_intensity: MetricRangeOut
    soil_moisture: MetricRangeOut


class EnvironmentRealtimeOut(BaseModel):
    """Realtime environmental metrics snapshot (temp, air humidity, light, soil moisture)."""

    device_code: str
    is_online: bool
    has_data: bool
    is_realtime: bool
    temperature: Optional[float] = Field(default=None, description="Nhiệt độ không khí (°C)")
    air_humidity: Optional[float] = Field(default=None, description="Độ ẩm không khí (%)")
    light_intensity: Optional[float] = Field(default=None, description="Cường độ ánh sáng (lux)")
    soil_moisture: Optional[float] = Field(default=None, description="Độ ẩm đất (%)")
    soil_raw_adc: Optional[int] = None
    light_raw_adc: Optional[int] = None
    units: dict[str, str] = Field(
        default_factory=lambda: {
            "temperature": "°C",
            "air_humidity": "%",
            "light_intensity": "lux",
            "soil_moisture": "%",
        }
    )
    is_anomaly: bool = False
    anomaly_reason: Optional[str] = None
    plant_id: Optional[int] = None
    plant_name: Optional[str] = None
    stage_code: Optional[str] = None
    stage_name: Optional[str] = None
    optimal_ranges: Optional[EnvironmentOptimalRangesOut] = None
    recorded_at: Optional[datetime] = None
    last_seen_at: Optional[datetime] = None
    age_seconds: Optional[float] = None
    server_time: datetime


ACTUATOR_ID_ALIASES: dict[str, str] = {
    "fan": "fan",
    "fan-01": "fan",
    "fan_01": "fan",
    "pump": "pump",
    "pump_1": "pump_1",
    "pump-01": "pump_1",
    "pump_01": "pump_1",
    "pump_2": "pump_2",
    "pump-02": "pump_2",
    "pump_02": "pump_2",
    "pump_12v": "pump_2",
    "pump-12v": "pump_2",
    "surface_pump": "pump_2",
    "surface-pump": "pump_2",
    "spray-01": "pump_2",
    "spray_01": "pump_2",
    "servo": "servo",
    "servo-01": "servo",
    "servo_01": "servo",
    "servo180": "servo",
    "servo_180": "servo",
    "servo-180": "servo",
}
BATCH_ACTUATOR_ALIASES: dict[str, str] = {
    **ACTUATOR_ID_ALIASES,
    "pump": "pump_1",
}


def _normalize_action_str(
    raw_action: Optional[str],
    raw_status: Optional[str],
    pwm: Optional[int],
    angle: Optional[int] = None,
) -> str:
    candidate = (raw_action or raw_status or "").strip().lower()
    if candidate in {"on", "start", "run", "true", "1"}:
        return "on"
    if candidate in {"off", "stop", "false", "0"}:
        return "off"
    if not candidate and pwm is not None:
        return "off" if pwm == 0 else "on"
    if not candidate and angle is not None:
        return "off" if angle == 0 else "on"
    raise ValueError(
        f"action/status không hợp lệ ('{raw_action or raw_status}'). Dùng 'on'/'off' hoặc 'START'/'STOP'."
    )


class ActionTriggerIn(BaseModel):
    """Trigger an actuator action (pump, pump_1/pump-01, pump_2/pump_12v/spray-01, fan/fan-01, servo/servo-01, grow_light, mister)."""

    device_code: str = Field(default="esp32-node-01", min_length=2, max_length=64)
    actuator: str
    action: Optional[str] = None
    intensity: Optional[int] = Field(
        default=None,
        ge=0,
        le=100,
        description="Cường độ hoạt động 0-100% (mặc định 100% khi bật, 0% khi tắt).",
    )
    pwm: Optional[int] = Field(
        default=None,
        ge=0,
        le=255,
        description="Tùy chọn PWM 0-255 (quy đổi sang intensity % nếu không truyền intensity).",
    )
    angle: Optional[int] = Field(
        default=None,
        ge=0,
        le=180,
        description="Tùy chọn góc quay Servo 180° (0-180 độ, tự quy đổi sang intensity %).",
    )
    duration_sec: Optional[int] = Field(default=None, ge=1, le=120)
    delay_sec: Optional[float] = Field(
        default=None,
        ge=0.0,
        le=60.0,
        description="Độ trễ thực thi lệnh (giây). Bỏ trống dùng mặc định 3s; truyền 0 để thực thi ngay.",
    )
    reason: Optional[str] = Field(default=None, max_length=255)

    @model_validator(mode="before")
    @classmethod
    def normalize_inputs(cls, data: object) -> object:
        if not isinstance(data, dict):
            return data
        out = dict(data)
        raw_act = str(out.get("actuator", "")).strip().lower()
        if raw_act in ACTUATOR_ID_ALIASES:
            out["actuator"] = ACTUATOR_ID_ALIASES[raw_act]
        if out.get("intensity") is None and out.get("pwm") is not None:
            pwm_val = int(out["pwm"])
            out["intensity"] = round(max(0, min(255, pwm_val)) * 100 / 255)
        if out.get("intensity") is None and out.get("angle") is not None:
            angle_val = max(0, min(180, int(out["angle"])))
            out["intensity"] = 0 if angle_val == 0 else max(1, round(angle_val * 100 / 180))
        return out

    @model_validator(mode="after")
    def validate_intensity_for_action(self) -> "ActionTriggerIn":
        if self.actuator not in {"pump", "pump_1", "pump_2", "fan", "servo", "grow_light", "mister"}:
            raise ValueError(f"Unsupported actuator: {self.actuator}")
        self.action = _normalize_action_str(self.action, None, self.pwm, self.angle)
        if self.action == "on" and self.intensity == 0:
            raise ValueError("Khi bật thiết bị ('on'), intensity phải > 0 hoặc bỏ trống (mặc định 100%).")
        return self


class ActionHistoryOut(BaseModel):
    """Action history entry displayed on the Web UI (both AI-auto and manual)."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    device_id: int
    device_code: Optional[str] = None
    plant_id: Optional[int] = None
    actuator: str
    action: str
    intensity: Optional[int] = None
    pwm_duty: Optional[int] = None
    angle: Optional[int] = None
    duration_sec: Optional[int] = None
    source: str
    status: str
    reason: Optional[str] = None
    ack_message: Optional[str] = None
    created_at: datetime
    acked_at: Optional[datetime] = None


class ActuatorControlItemIn(BaseModel):
    """Desired state & intensity for a single actuator (fan/fan-01, pump_1/pump-01, pump_2/pump_12v/spray-01, servo/servo-01)."""

    action: Optional[str] = None
    status: Optional[str] = Field(
        default=None,
        description="Tùy chọn alias cho action (vd: 'STOP', 'OFF', 'ON', 'START').",
    )
    intensity: Optional[int] = Field(
        default=None,
        ge=0,
        le=100,
        description="Cường độ 0-100% (mặc định 100% khi bật, tự động 0% khi tắt).",
    )
    pwm: Optional[int] = Field(
        default=None,
        ge=0,
        le=255,
        description="Tùy chọn PWM 0-255 (quy đổi sang intensity % nếu không truyền intensity).",
    )
    angle: Optional[int] = Field(
        default=None,
        ge=0,
        le=180,
        description="Tùy chọn góc quay Servo 180° (0-180 độ, tự quy đổi sang intensity %).",
    )
    duration_sec: Optional[int] = Field(
        default=None,
        ge=1,
        le=120,
        description="Thời gian chạy tự động ngắt (giây, thường dùng cho máy bơm).",
    )

    @model_validator(mode="after")
    def validate_item(self) -> "ActuatorControlItemIn":
        resolved_action = _normalize_action_str(self.action, self.status, self.pwm, self.angle)
        self.action = resolved_action
        if self.intensity is None and self.pwm is not None:
            self.intensity = round(self.pwm * 100 / 255)
        if self.intensity is None and self.angle is not None:
            self.intensity = 0 if self.angle == 0 else max(1, round(self.angle * 100 / 180))
        if self.action == "on" and self.intensity == 0:
            raise ValueError("Khi bật thiết bị ('on'), intensity phải từ 1..100 hoặc bỏ trống (mặc định 100%).")
        if self.action == "off":
            self.intensity = 0
        return self


class DeviceControlBatchIn(BaseModel):
    """Control request for fan (fan-01), pump_1 (pump-01), pump_2 (pump_12v/spray-01), and/or servo (servo-01)."""

    device_code: str = Field(default="esp32-node-01", min_length=2, max_length=64)
    fan: Optional[ActuatorControlItemIn] = Field(default=None, description="Điều khiển quạt (fan / fan-01)")
    pump_1: Optional[ActuatorControlItemIn] = Field(default=None, description="Điều khiển máy bơm 1 (pump_1 / pump-01)")
    pump_2: Optional[ActuatorControlItemIn] = Field(default=None, description="Điều khiển máy bơm nổi 12V (pump_2 / pump_12v / spray-01)")
    servo: Optional[ActuatorControlItemIn] = Field(default=None, description="Điều khiển Servo 180° (servo / servo-01 / servo180)")
    mode: Optional[Literal["manual", "auto_ai"]] = Field(
        default=None,
        description="Tùy chọn chuyển chế độ chăm sóc ('manual' hoặc 'auto_ai').",
    )
    delay_sec: Optional[float] = Field(
        default=None,
        ge=0.0,
        le=60.0,
        description="Độ trễ trước khi thực thi xuống phần cứng (giây). Mặc định 3.0s; truyền 0 cho E-STOP.",
    )
    reason: Optional[str] = Field(default=None, max_length=255)

    @model_validator(mode="before")
    @classmethod
    def normalize_hmi_payload(cls, data: object) -> object:
        if not isinstance(data, dict):
            return data
        out = dict(data)
        # Normalize mode aliases from Web HMI ("AUTO", "auto", "MANUAL", etc.)
        raw_mode = out.get("mode")
        if isinstance(raw_mode, str):
            norm_mode = raw_mode.strip().lower().replace("-", "_").replace(" ", "_")
            if norm_mode in {"auto", "auto_ai", "all_auto"}:
                out["mode"] = "auto_ai"
            elif norm_mode in {"manual", "all_manual"}:
                out["mode"] = "manual"

        # Support alias keys like fan-01, pump-01, pump-12v, spray-01, servo-01 at top level
        for alias_key, canonical_key in BATCH_ACTUATOR_ALIASES.items():
            if canonical_key in {"fan", "pump_1", "pump_2", "servo"} and alias_key in out and canonical_key not in out:
                out[canonical_key] = out.pop(alias_key)

        # Support single-item shorthand: {"device_id": "fan-01", "status": "STOP", "pwm": 0}
        single_target = out.get("actuator") or out.get("device_id")
        if isinstance(single_target, str):
            mapped = BATCH_ACTUATOR_ALIASES.get(single_target.strip().lower())
            if mapped in {"fan", "pump_1", "pump_2", "servo"} and mapped not in out:
                out[mapped] = {
                    "action": out.get("action"),
                    "status": out.get("status"),
                    "intensity": out.get("intensity"),
                    "pwm": out.get("pwm"),
                    "angle": out.get("angle"),
                    "duration_sec": out.get("duration_sec"),
                }
        return out

    @model_validator(mode="after")
    def require_at_least_one_actuator(self) -> "DeviceControlBatchIn":
        if self.fan is None and self.pump_1 is None and self.pump_2 is None and self.servo is None:
            raise ValueError(
                "Cần truyền ít nhất một thiết bị để điều khiển: fan (fan-01), pump_1 (pump-01), pump_2 (pump_12v / spray-01) hoặc servo (servo-01)."
            )
        return self


class ActuatorStatusItemOut(BaseModel):
    """Current ON/OFF state and intensity of an actuator."""

    actuator: str
    device_id: Optional[str] = None
    label: str
    is_on: bool
    state: Literal["on", "off"]
    intensity: int = Field(..., ge=0, le=100, description="Cường độ hiện tại (0-100%)")
    intensity_unit: str = "%"
    pwm_duty: int = Field(..., ge=0, le=255, description="Giá trị PWM 8-bit quy đổi (0-255)")
    angle: Optional[int] = Field(default=None, ge=0, le=180, description="Góc quay hiện tại nếu là Servo 180° (0-180 độ)")
    duration_sec: Optional[int] = None
    remaining_sec: Optional[float] = None
    source: Optional[str] = None
    command_status: Optional[str] = None
    updated_at: Optional[datetime] = None


class DeviceActuatorStatusOut(BaseModel):
    """Live ON/OFF status and intensity snapshot for fan, pump_1, pump_2 (12V), and servo."""

    device_code: str
    is_online: bool
    care_mode: Optional[str] = None
    fan: ActuatorStatusItemOut
    pump_1: ActuatorStatusItemOut
    pump_2: ActuatorStatusItemOut
    servo: ActuatorStatusItemOut
    by_id: dict[str, ActuatorStatusItemOut] = Field(default_factory=dict)
    other_actuators: dict[str, ActuatorStatusItemOut] = Field(default_factory=dict)
    server_time: datetime


class DeviceControlBatchOut(BaseModel):
    """Response after controlling fan and/or pumps, including updated device status."""

    device_code: str
    scheduled_delay_sec: float = 0.0
    execute_at: Optional[datetime] = None
    commands: list[ActionHistoryOut]
    status: DeviceActuatorStatusOut


class EmergencyStopIn(BaseModel):
    """Immediate E-STOP request from Web HMI to shut down all actuators with zero delay."""

    device_code: str = Field(default="esp32-node-01", min_length=2, max_length=64)
    lock_manual: bool = Field(
        default=True,
        description="Khóa sang chế độ manual để Auto AI không tự bật lại thiết bị sau E-STOP.",
    )
    reason: Optional[str] = Field(default=None, max_length=255)


class EmergencyStopOut(BaseModel):
    """Response returned immediately after executing an E-STOP."""

    device_code: str
    emergency_stopped: bool = True
    care_mode: Optional[str] = None
    cancelled_pending_count: int = 0
    commands: list[ActionHistoryOut]
    status: DeviceActuatorStatusOut
    message: str
    triggered_at: datetime


class AlertOut(BaseModel):
    """Alert / warning notification pushed to Web HMI."""

    id: str
    device_code: str
    plant_id: Optional[int] = None
    event_type: str
    severity: Literal["info", "warning", "critical"]
    metric: Optional[str] = None
    status_label: Optional[str] = None
    current_value: Optional[float] = None
    min_threshold: Optional[float] = None
    max_threshold: Optional[float] = None
    unit: Optional[str] = None
    title: str
    message: str
    created_at: datetime


class AlertFeedOut(BaseModel):
    """Snapshot of current threshold alerts and historical care alerts."""

    device_code: str
    active_alerts: list[AlertOut]
    history: list[AlertOut]
    counts: dict[str, int]
    server_time: datetime


class CareModeSwitchIn(BaseModel):
    """Switch care mode between MANUAL and AUTO (auto_ai) from Web HMI."""

    device_code: str = Field(default="esp32-node-01", min_length=2, max_length=64)
    mode: Literal["manual", "auto_ai"]
    reason: Optional[str] = Field(default=None, max_length=255)

    @model_validator(mode="before")
    @classmethod
    def normalize_mode_alias(cls, data: object) -> object:
        if not isinstance(data, dict):
            return data
        out = dict(data)
        raw_mode = out.get("mode")
        if isinstance(raw_mode, str):
            norm = raw_mode.strip().lower().replace("-", "_").replace(" ", "_")
            if norm in {"auto", "auto_ai", "all_auto"}:
                out["mode"] = "auto_ai"
            elif norm in {"manual", "all_manual"}:
                out["mode"] = "manual"
        return out


class CareModeSwitchOut(BaseModel):
    """Response after switching plant care mode."""

    device_code: str
    plant_id: Optional[int] = None
    care_mode: str
    ai_auto_control_enabled: bool
    control_delay_seconds: float
    cancelled_pending_count: int = 0
    status: DeviceActuatorStatusOut
    message: str
