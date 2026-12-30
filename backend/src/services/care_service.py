"""Core orchestration service connecting ESP32 telemetry/camera with MySQL & AI modules."""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from functools import lru_cache
from pathlib import Path
from typing import Optional
from uuid import uuid4

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from src.ai.anomaly_detector import SensorAnomalyDetector
from src.ai.care_predictor import (
    DEFAULT_THRESHOLDS,
    CareInput,
    StageAwareCarePredictor,
    StageThresholds,
)
from src.ai.vision_analyzer import PlantVisionAnalyzer
from src.core.config import BASE_DIR, get_settings
from src.models.entities import (
    ActuatorState,
    AIPrediction,
    CameraCapture,
    CareLog,
    ControlCommand,
    Device,
    GrowthStage,
    Plant,
    SensorReading,
    utcnow,
)
from src.schemas.ai import CareDecisionOut, VisionAnalysisOut
from src.schemas.esp32 import ActuatorCommandOut, ESP32TelemetryIn, ESP32TelemetryResponse
from src.schemas.sensor import (
    ActuatorStatusItemOut,
    DeviceActuatorStatusOut,
    EnvironmentOptimalRangesOut,
    EnvironmentRealtimeOut,
    MetricRangeOut,
)

ACTUATOR_LABELS_VI: dict[str, str] = {
    "fan": "Quạt làm mát",
    "pump_1": "Máy bơm 1 (tưới nước)",
    "pump_2": "Máy bơm nổi 12V (bơm 2)",
    "pump": "Máy bơm chính",
    "servo": "Servo 180°",
    "grow_light": "Đèn quang hợp",
    "mister": "Phun sương",
}
ACTUATOR_DEVICE_IDS: dict[str, str] = {
    "fan": "fan-01",
    "pump_1": "pump-01",
    "pump_2": "spray-01",
    "servo": "servo-01",
}
PRIMARY_ACTUATORS: tuple[str, ...] = ("fan", "pump_1", "pump_2", "servo")


def normalize_intensity(action: str, intensity: Optional[int]) -> int:
    """Resolve effective 0-100% intensity from desired action and optional intensity."""
    if action == "off":
        return 0
    if intensity is None:
        return 100
    return max(1, min(100, intensity))


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class CareService:
    """Orchestrates sensor ingestion, vision analysis, AI predictions, and actuator commands."""

    @staticmethod
    def _resolve_model_file(path_str: Optional[str]) -> Optional[str]:
        if not path_str:
            return None
        candidate = Path(path_str)
        if not candidate.is_absolute():
            candidate = BASE_DIR / candidate
        return str(candidate) if candidate.exists() else None

    def __init__(self) -> None:
        settings = get_settings()
        stage_yolo_path = self._resolve_model_file(settings.stage_yolo_model_path)
        health_yolo_path = (
            self._resolve_model_file(settings.health_yolo_model_path)
            or self._resolve_model_file("best.pt")
        )
        self.anomaly_detector = SensorAnomalyDetector()
        self.vision_analyzer = PlantVisionAnalyzer(
            onnx_model_path=settings.vision_model_path,
            stage_yolo_model_path=stage_yolo_path,
            health_yolo_model_path=health_yolo_path,
            yolo_conf=settings.yolo_confidence_threshold,
        )
        self.care_predictor = StageAwareCarePredictor(
            model_dir=settings.model_path,
            max_pump_duration_sec=settings.max_pump_duration_seconds,
        )

    def resolve_plant_stage(self, db: Session, plant: Plant) -> Optional[GrowthStage]:
        """Resolve the active GrowthStage row for a plant."""
        stage: Optional[GrowthStage] = None
        if plant.current_stage_id is not None:
            stage = db.get(GrowthStage, plant.current_stage_id)

        if stage is None:
            age_days = max(0, (date.today() - plant.planted_at).days)
            stages = db.scalars(
                select(GrowthStage)
                .where(GrowthStage.species_id == plant.species_id)
                .order_by(GrowthStage.stage_order)
            ).all()
            for candidate in stages:
                if candidate.min_day <= age_days and (
                    candidate.max_day is None or age_days <= candidate.max_day
                ):
                    stage = candidate
                    break
            if stage is None and stages:
                stage = stages[-1]
        return stage

    def resolve_plant_thresholds(self, db: Session, plant: Plant) -> StageThresholds:
        """Resolve optimal environmental thresholds for the plant's current growth stage."""
        stage = self.resolve_plant_stage(db, plant)
        if stage is None:
            return DEFAULT_THRESHOLDS

        return StageThresholds(
            stage_code=stage.stage_code,
            stage_order=stage.stage_order,
            soil_moisture_min=stage.soil_moisture_min,
            soil_moisture_max=stage.soil_moisture_max,
            temp_min=stage.temp_min,
            temp_max=stage.temp_max,
            air_humidity_min=stage.air_humidity_min,
            air_humidity_max=stage.air_humidity_max,
            light_min=stage.light_min,
            light_max=stage.light_max,
            default_pump_duration_sec=stage.default_pump_duration_sec,
        )

    def get_environment_snapshot(
        self,
        db: Session,
        device: Device,
        reading: Optional[SensorReading] = None,
        stale_after_sec: float = 60.0,
    ) -> EnvironmentRealtimeOut:
        """Build a realtime environmental snapshot (temp, air humidity, light, soil moisture)."""
        if reading is None:
            reading = db.scalar(
                select(SensorReading)
                .where(SensorReading.device_id == device.id)
                .order_by(desc(SensorReading.recorded_at), desc(SensorReading.id))
                .limit(1)
            )

        plant_name: Optional[str] = None
        stage_code: Optional[str] = None
        stage_name: Optional[str] = None
        optimal_ranges: Optional[EnvironmentOptimalRangesOut] = None

        if device.plant_id is not None:
            plant = db.get(Plant, device.plant_id)
            if plant is not None:
                plant_name = plant.name
                stage = self.resolve_plant_stage(db, plant)
                if stage is not None:
                    stage_code = stage.stage_code
                    stage_name = stage.stage_name
                    optimal_ranges = EnvironmentOptimalRangesOut(
                        temperature=MetricRangeOut(min=stage.temp_min, max=stage.temp_max, unit="°C"),
                        air_humidity=MetricRangeOut(
                            min=stage.air_humidity_min, max=stage.air_humidity_max, unit="%"
                        ),
                        light_intensity=MetricRangeOut(
                            min=stage.light_min, max=stage.light_max, unit="lux"
                        ),
                        soil_moisture=MetricRangeOut(
                            min=stage.soil_moisture_min, max=stage.soil_moisture_max, unit="%"
                        ),
                    )

        now = utcnow()
        age_seconds: Optional[float] = None
        if reading is not None:
            age_seconds = round(max(0.0, (now - reading.recorded_at).total_seconds()), 2)

        return EnvironmentRealtimeOut(
            device_code=device.device_code,
            is_online=device.is_online,
            has_data=reading is not None,
            is_realtime=bool(
                reading is not None
                and device.is_online
                and age_seconds is not None
                and age_seconds <= stale_after_sec
            ),
            temperature=reading.temperature if reading else None,
            air_humidity=reading.air_humidity if reading else None,
            light_intensity=reading.light_intensity if reading else None,
            soil_moisture=reading.soil_moisture if reading else None,
            soil_raw_adc=reading.soil_raw_adc if reading else None,
            light_raw_adc=reading.light_raw_adc if reading else None,
            is_anomaly=reading.is_anomaly if reading else False,
            anomaly_reason=reading.anomaly_reason if reading else None,
            plant_id=device.plant_id,
            plant_name=plant_name,
            stage_code=stage_code,
            stage_name=stage_name,
            optimal_ranges=optimal_ranges,
            recorded_at=reading.recorded_at if reading else None,
            last_seen_at=device.last_seen_at,
            age_seconds=age_seconds,
            server_time=now,
        )

    def ingest_telemetry(
        self, db: Session, device: Device, payload: ESP32TelemetryIn
    ) -> ESP32TelemetryResponse:
        """Store ESP32 sensor telemetry, detect anomalies, run AI prediction, and queue commands."""
        settings = get_settings()
        now = utcnow()

        device.is_online = True
        device.last_seen_at = now
        if payload.ip_address:
            device.ip_address = payload.ip_address
        if payload.firmware_version:
            device.firmware_version = payload.firmware_version

        self._sync_reported_actuators(db, device, payload)

        recent_rows = db.execute(
            select(
                SensorReading.soil_moisture,
                SensorReading.temperature,
                SensorReading.air_humidity,
                SensorReading.light_intensity,
            )
            .where(SensorReading.device_id == device.id)
            .order_by(desc(SensorReading.recorded_at))
            .limit(5)
        ).all()

        anomaly = self.anomaly_detector.evaluate(
            soil_moisture=payload.soil_moisture,
            temperature=payload.temperature,
            air_humidity=payload.air_humidity,
            light_intensity=payload.light_intensity,
            recent_readings=recent_rows,
        )

        reading = SensorReading(
            device_id=device.id,
            plant_id=device.plant_id,
            soil_moisture=payload.soil_moisture,
            temperature=payload.temperature,
            air_humidity=payload.air_humidity,
            light_intensity=payload.light_intensity,
            soil_raw_adc=payload.soil_raw_adc,
            light_raw_adc=payload.light_raw_adc,
            is_anomaly=anomaly.is_anomaly,
            anomaly_reason=anomaly.reason,
            recorded_at=now,
        )
        db.add(reading)
        db.flush()

        stage_code: Optional[str] = None
        ai_summary: Optional[str] = None

        if device.plant_id is not None:
            plant = db.get(Plant, device.plant_id)
            if plant is not None:
                if anomaly.is_anomaly:
                    db.add(
                        CareLog(
                            plant_id=plant.id,
                            event_type="sensor_anomaly",
                            severity="warning",
                            message=anomaly.reason or "Phát hiện dữ liệu cảm biến bất thường.",
                        )
                    )
                else:
                    thresholds = self.resolve_plant_thresholds(db, plant)
                    stage_code = thresholds.stage_code

                    latest_capture = db.scalar(
                        select(CameraCapture)
                        .where(CameraCapture.plant_id == plant.id)
                        .order_by(desc(CameraCapture.captured_at))
                        .limit(1)
                    )
                    health_score = (
                        latest_capture.health_score
                        if latest_capture and latest_capture.health_score is not None
                        else 85.0
                    )

                    decision = self.care_predictor.predict(
                        CareInput(
                            soil_moisture=payload.soil_moisture,
                            temperature=payload.temperature,
                            air_humidity=payload.air_humidity,
                            light_intensity=payload.light_intensity,
                            thresholds=thresholds,
                            plant_health_score=health_score,
                        )
                    )
                    ai_summary = decision.reasoning

                    prediction = AIPrediction(
                        plant_id=plant.id,
                        sensor_reading_id=reading.id,
                        capture_id=latest_capture.id if latest_capture else None,
                        stage_code=decision.stage_code,
                        should_water=decision.should_water,
                        recommended_pump_sec=decision.recommended_pump_sec,
                        should_turn_on_light=decision.should_turn_on_light,
                        should_turn_on_fan=decision.should_turn_on_fan,
                        should_turn_on_mister=decision.should_turn_on_mister,
                        confidence=decision.confidence,
                        model_version=decision.model_version,
                        reasoning=decision.reasoning,
                    )
                    db.add(prediction)
                    db.flush()

                    if (
                        plant.care_mode == "auto_ai"
                        and settings.ai_auto_control_enabled
                        and decision.confidence >= settings.ai_min_confidence_for_auto_action
                    ):
                        self._enqueue_ai_commands(db, device, plant, prediction, decision)

        # Flush newly queued AI commands before selecting pending commands (autoflush=False)
        db.flush()

        # Fetch all pending commands ready for immediate dispatch (excluding commands waiting on 3s delay)
        from src.services.action_delay_service import action_delay_scheduler

        delayed_ids = action_delay_scheduler.delayed_command_ids(device.device_code)
        pending_stmt = select(ControlCommand).where(
            ControlCommand.device_id == device.id,
            ControlCommand.status == "pending",
        )
        if delayed_ids:
            pending_stmt = pending_stmt.where(ControlCommand.id.notin_(delayed_ids))
        pending_cmds = db.scalars(pending_stmt.order_by(ControlCommand.created_at)).all()

        cmd_outputs = [ActuatorCommandOut.model_validate(cmd) for cmd in pending_cmds]
        for cmd in pending_cmds:
            cmd.status = "sent"

        db.commit()

        return ESP32TelemetryResponse(
            reading_id=reading.id,
            device_code=device.device_code,
            plant_id=device.plant_id,
            stage_code=stage_code,
            is_anomaly=anomaly.is_anomaly,
            anomaly_reason=anomaly.reason,
            ai_summary=ai_summary,
            commands=cmd_outputs,
        )

    def _enqueue_ai_commands(
        self,
        db: Session,
        device: Device,
        plant: Plant,
        prediction: AIPrediction,
        decision: CareDecisionOut,
    ) -> None:
        settings = get_settings()
        now = utcnow()

        if decision.should_water and decision.recommended_pump_sec > 0:
            pump_override = db.scalar(
                select(ActuatorState).where(
                    ActuatorState.device_id == device.id,
                    ActuatorState.actuator.in_(("pump", "pump_1")),
                    ActuatorState.manual_override_until.is_not(None),
                    ActuatorState.manual_override_until > now,
                )
            )
            cooldown_since = now - timedelta(seconds=settings.pump_cooldown_seconds)
            recent_pump = db.scalar(
                select(ControlCommand)
                .where(
                    ControlCommand.device_id == device.id,
                    ControlCommand.actuator.in_(("pump", "pump_1")),
                    ControlCommand.action == "on",
                    ControlCommand.created_at >= cooldown_since,
                )
                .limit(1)
            )
            if recent_pump is None and pump_override is None:
                pump_reason = (
                    f"AI tự động bật bơm {decision.recommended_pump_sec}s "
                    f"(giai đoạn {decision.stage_code})."
                )
                pump_cmd = ControlCommand(
                    device_id=device.id,
                    plant_id=plant.id,
                    prediction_id=prediction.id,
                    source="ai_auto",
                    actuator="pump",
                    action="on",
                    intensity=100,
                    duration_sec=decision.recommended_pump_sec,
                    status="pending",
                    reason=pump_reason,
                )
                db.add(pump_cmd)
                db.flush()
                self.sync_actuator_state(
                    db=db,
                    device=device,
                    actuator="pump",
                    is_on=True,
                    intensity=100,
                    duration_sec=decision.recommended_pump_sec,
                    source="ai_auto",
                    command_id=pump_cmd.id,
                )
                db.add(
                    CareLog(
                        plant_id=plant.id,
                        event_type="watered",
                        severity="info",
                        message=pump_reason,
                    )
                )

        actuator_states = {
            "grow_light": ("on" if decision.should_turn_on_light else "off", "đèn quang hợp"),
            "fan": ("on" if decision.should_turn_on_fan else "off", "quạt thông gió"),
            "mister": ("on" if decision.should_turn_on_mister else "off", "phun sương"),
        }
        ai_cooldown_since = now - timedelta(seconds=settings.ai_command_cooldown_seconds)
        for actuator, (desired_action, label_vi) in actuator_states.items():
            state_row = db.scalar(
                select(ActuatorState).where(
                    ActuatorState.device_id == device.id,
                    ActuatorState.actuator == actuator,
                )
            )
            if state_row is not None:
                if state_row.manual_override_until is not None and now < state_row.manual_override_until:
                    continue
                current_action = "on" if state_row.is_on else "off"
                if current_action == desired_action:
                    continue
            else:
                last_cmd = db.scalar(
                    select(ControlCommand)
                    .where(
                        ControlCommand.device_id == device.id,
                        ControlCommand.actuator == actuator,
                        ControlCommand.status != "failed",
                    )
                    .order_by(desc(ControlCommand.created_at))
                    .limit(1)
                )
                # Only enqueue state changes (or first-time ON) to avoid spamming identical OFF commands
                if last_cmd is None and desired_action == "off":
                    continue
                if last_cmd is not None and last_cmd.action == desired_action:
                    continue

            recent_ai_cmd = db.scalar(
                select(ControlCommand)
                .where(
                    ControlCommand.device_id == device.id,
                    ControlCommand.actuator == actuator,
                    ControlCommand.action == desired_action,
                    ControlCommand.source == "ai_auto",
                    ControlCommand.created_at >= ai_cooldown_since,
                )
                .limit(1)
            )
            if recent_ai_cmd is not None:
                continue

            action_reason = (
                f"AI tự động {'bật' if desired_action == 'on' else 'tắt'} {label_vi} "
                f"(giai đoạn {decision.stage_code})."
            )
            cmd_intensity = normalize_intensity(desired_action, None)
            cmd = ControlCommand(
                device_id=device.id,
                plant_id=plant.id,
                prediction_id=prediction.id,
                source="ai_auto",
                actuator=actuator,
                action=desired_action,
                intensity=cmd_intensity,
                status="pending",
                reason=action_reason,
            )
            db.add(cmd)
            db.flush()
            self.sync_actuator_state(
                db=db,
                device=device,
                actuator=actuator,
                is_on=(desired_action == "on"),
                intensity=cmd_intensity,
                duration_sec=None,
                source="ai_auto",
                command_id=cmd.id,
            )
            db.add(
                CareLog(
                    plant_id=plant.id,
                    event_type=f"{actuator}_{desired_action}",
                    severity="info",
                    message=action_reason,
                )
            )

    def sync_actuator_state(
        self,
        db: Session,
        device: Device,
        actuator: str,
        is_on: bool,
        intensity: Optional[int],
        duration_sec: Optional[int],
        source: str,
        command_id: Optional[int] = None,
    ) -> ActuatorState:
        """Create or update the persisted ON/OFF and intensity state for a device actuator."""
        settings = get_settings()
        now = utcnow()
        resolved_intensity = 0 if not is_on else (100 if intensity is None else max(1, min(100, intensity)))
        pwm_duty = round(resolved_intensity * 255 / 100)
        resolved_duration = duration_sec if is_on else None
        auto_off_at = (
            now + timedelta(seconds=resolved_duration)
            if is_on and resolved_duration is not None
            else None
        )

        state_row = db.scalar(
            select(ActuatorState).where(
                ActuatorState.device_id == device.id,
                ActuatorState.actuator == actuator,
            )
        )
        if state_row is None:
            manual_until = (
                now + timedelta(seconds=settings.manual_override_seconds)
                if source == "manual"
                else None
            )
            state_row = ActuatorState(
                device_id=device.id,
                actuator=actuator,
                is_on=is_on,
                intensity=resolved_intensity,
                pwm_duty=pwm_duty,
                duration_sec=resolved_duration,
                auto_off_at=auto_off_at,
                manual_override_until=manual_until,
                source=source,
                last_command_id=command_id,
                updated_at=now,
            )
            db.add(state_row)
        else:
            state_row.is_on = is_on
            state_row.intensity = resolved_intensity
            state_row.pwm_duty = pwm_duty
            state_row.duration_sec = resolved_duration
            state_row.auto_off_at = auto_off_at
            if source == "manual":
                state_row.manual_override_until = now + timedelta(
                    seconds=settings.manual_override_seconds
                )
            if source != "device_report" or state_row.source != "manual":
                state_row.source = source
            if command_id is not None:
                state_row.last_command_id = command_id
            state_row.updated_at = now
        db.flush()
        return state_row

    def _sync_reported_actuators(
        self, db: Session, device: Device, payload: ESP32TelemetryIn
    ) -> None:
        now = utcnow()
        recent_cutoff = now - timedelta(seconds=10)
        servo_intensity_val = payload.servo_intensity
        if servo_intensity_val is None and payload.servo_angle is not None:
            servo_intensity_val = (
                0 if payload.servo_angle == 0 else max(1, round(payload.servo_angle * 100 / 180))
            )
        reported = (
            ("fan", payload.fan_on, payload.fan_intensity),
            ("pump_1", payload.pump_1_on, payload.pump_1_intensity),
            ("pump_2", payload.pump_2_on, payload.pump_2_intensity),
            ("servo", payload.servo_on, servo_intensity_val),
        )
        for actuator, is_on_val, intensity_val in reported:
            if is_on_val is None and intensity_val is None:
                continue
            pending_manual = db.scalar(
                select(ControlCommand)
                .where(
                    ControlCommand.device_id == device.id,
                    ControlCommand.actuator == actuator,
                    ControlCommand.source == "manual",
                    ControlCommand.status.in_(("pending", "sent")),
                    ControlCommand.created_at >= recent_cutoff,
                )
                .limit(1)
            )
            if pending_manual is not None:
                continue
            inferred_on = (
                is_on_val if is_on_val is not None else bool(intensity_val and intensity_val > 0)
            )
            self.sync_actuator_state(
                db=db,
                device=device,
                actuator=actuator,
                is_on=inferred_on,
                intensity=intensity_val,
                duration_sec=None,
                source="device_report",
            )

    def create_manual_commands(
        self,
        db: Session,
        device: Device,
        items: list[tuple[str, str, Optional[int], Optional[int], Optional[str]]],
        care_mode: Optional[str] = None,
        apply_state_immediately: bool = True,
    ) -> list[ControlCommand]:
        """Persist one or more manual actuator commands, update states, and log care events."""
        if care_mode is not None and device.plant_id is not None:
            plant = db.get(Plant, device.plant_id)
            if plant is not None:
                plant.care_mode = care_mode
                if care_mode == "manual":
                    stale_auto_cmds = db.scalars(
                        select(ControlCommand).where(
                            ControlCommand.device_id == device.id,
                            ControlCommand.source == "ai_auto",
                            ControlCommand.status.in_(("pending", "sent")),
                        )
                    ).all()
                    for auto_cmd in stale_auto_cmds:
                        auto_cmd.status = "expired"
                        auto_cmd.ack_message = "Expired when manual control triggered"
                        auto_cmd.acked_at = utcnow()
                elif care_mode == "auto_ai":
                    existing_states = db.scalars(
                        select(ActuatorState).where(ActuatorState.device_id == device.id)
                    ).all()
                    for st in existing_states:
                        st.manual_override_until = None

        created: list[ControlCommand] = []
        for actuator, action, intensity, duration_sec, reason in items:
            stale_cmds = db.scalars(
                select(ControlCommand).where(
                    ControlCommand.device_id == device.id,
                    ControlCommand.actuator == actuator,
                    ControlCommand.status.in_(("pending", "sent")),
                )
            ).all()
            for stale in stale_cmds:
                stale.status = "expired"

            resolved_intensity = normalize_intensity(action, intensity)
            resolved_duration = duration_sec if action == "on" else None
            label_vi = ACTUATOR_LABELS_VI.get(actuator, actuator)
            action_reason = reason or (
                f"Điều khiển từ Web: {'BẬT' if action == 'on' else 'TẮT'} {label_vi}"
                + (f" (cường độ {resolved_intensity}%)" if action == "on" else "")
                + (f" trong {resolved_duration}s" if resolved_duration else "")
            )
            cmd = ControlCommand(
                device_id=device.id,
                plant_id=device.plant_id,
                source="manual",
                actuator=actuator,
                action=action,
                intensity=resolved_intensity,
                duration_sec=resolved_duration,
                status="pending",
                reason=action_reason,
            )
            db.add(cmd)
            db.flush()
            if apply_state_immediately:
                self.sync_actuator_state(
                    db=db,
                    device=device,
                    actuator=actuator,
                    is_on=(action == "on"),
                    intensity=resolved_intensity,
                    duration_sec=resolved_duration,
                    source="manual",
                    command_id=cmd.id,
                )
            if device.plant_id is not None:
                db.add(
                    CareLog(
                        plant_id=device.plant_id,
                        event_type=f"{actuator}_{action}",
                        severity="info",
                        message=action_reason,
                    )
                )
            created.append(cmd)

        db.commit()
        for cmd in created:
            db.refresh(cmd)
        return created

    def set_care_mode(
        self,
        db: Session,
        device: Device,
        care_mode: str,
        reason: Optional[str] = None,
    ) -> tuple[Optional[int], str]:
        """Switch care_mode ('manual' or 'auto_ai'), expire stale AI commands on manual, and log."""
        if device.plant_id is not None:
            plant = db.get(Plant, device.plant_id)
            if plant is not None:
                plant.care_mode = care_mode
                if care_mode == "manual":
                    stale_auto_cmds = db.scalars(
                        select(ControlCommand).where(
                            ControlCommand.device_id == device.id,
                            ControlCommand.source == "ai_auto",
                            ControlCommand.status.in_(("pending", "sent")),
                        )
                    ).all()
                    for cmd in stale_auto_cmds:
                        cmd.status = "expired"
                        cmd.ack_message = "Expired when switching to manual mode"
                        cmd.acked_at = utcnow()
                elif care_mode == "auto_ai":
                    existing_states = db.scalars(
                        select(ActuatorState).where(ActuatorState.device_id == device.id)
                    ).all()
                    for st in existing_states:
                        st.manual_override_until = None

                db.add(
                    CareLog(
                        plant_id=plant.id,
                        event_type=f"mode_{care_mode}",
                        severity="info",
                        message=reason or f"Chuyển chế độ chăm sóc sang {care_mode}.",
                    )
                )
        db.commit()
        return device.plant_id, care_mode

    def execute_emergency_stop(
        self,
        db: Session,
        device: Device,
        lock_manual: bool = True,
        reason: Optional[str] = None,
    ) -> tuple[list[ControlCommand], Optional[str]]:
        """Immediately turn OFF all actuators, expire pending commands, and optionally lock manual mode."""
        care_mode: Optional[str] = None
        if device.plant_id is not None:
            plant = db.get(Plant, device.plant_id)
            if plant is not None:
                if lock_manual:
                    plant.care_mode = "manual"
                care_mode = plant.care_mode

        stale_cmds = db.scalars(
            select(ControlCommand).where(
                ControlCommand.device_id == device.id,
                ControlCommand.status.in_(("pending", "sent")),
            )
        ).all()
        for stale in stale_cmds:
            stale.status = "expired"

        active_extras = db.scalars(
            select(ActuatorState.actuator).where(
                ActuatorState.device_id == device.id,
                ActuatorState.is_on.is_(True),
            )
        ).all()
        targets: list[str] = list(PRIMARY_ACTUATORS)
        for act in active_extras:
            if act not in targets:
                targets.append(act)

        estop_reason = reason or "E-STOP KHẨN CẤP từ Web HMI: tắt toàn bộ quạt và máy bơm."
        created: list[ControlCommand] = []
        for actuator in targets:
            cmd = ControlCommand(
                device_id=device.id,
                plant_id=device.plant_id,
                source="manual",
                actuator=actuator,
                action="off",
                intensity=0,
                duration_sec=None,
                status="pending",
                reason=estop_reason,
            )
            db.add(cmd)
            db.flush()
            self.sync_actuator_state(
                db=db,
                device=device,
                actuator=actuator,
                is_on=False,
                intensity=0,
                duration_sec=None,
                source="manual",
                command_id=cmd.id,
            )
            created.append(cmd)

        if device.plant_id is not None:
            db.add(
                CareLog(
                    plant_id=device.plant_id,
                    event_type="emergency_stop",
                    severity="critical",
                    message=estop_reason,
                )
            )

        db.commit()
        for cmd in created:
            db.refresh(cmd)
        return created, care_mode

    def get_actuator_status(self, db: Session, device: Device) -> DeviceActuatorStatusOut:
        """Return live ON/OFF status and intensity for fan, pump_1, pump_2, and any extras."""
        now = utcnow()
        rows = db.scalars(
            select(ActuatorState).where(ActuatorState.device_id == device.id)
        ).all()

        expired_any = False
        for row in rows:
            if row.is_on and row.auto_off_at is not None and now >= row.auto_off_at:
                row.is_on = False
                row.intensity = 0
                row.pwm_duty = 0
                row.duration_sec = None
                row.auto_off_at = None
                row.updated_at = now
                expired_any = True
        if expired_any:
            db.commit()

        cmd_ids = [row.last_command_id for row in rows if row.last_command_id is not None]
        cmd_statuses: dict[int, str] = {}
        if cmd_ids:
            cmd_rows = db.execute(
                select(ControlCommand.id, ControlCommand.status).where(
                    ControlCommand.id.in_(cmd_ids)
                )
            ).all()
            cmd_statuses = {cid: cstatus for cid, cstatus in cmd_rows}

        care_mode: Optional[str] = None
        if device.plant_id is not None:
            plant = db.get(Plant, device.plant_id)
            if plant is not None:
                care_mode = plant.care_mode

        state_map = {row.actuator: row for row in rows}

        def _build_item(actuator: str) -> ActuatorStatusItemOut:
            row = state_map.get(actuator)
            label = ACTUATOR_LABELS_VI.get(actuator, actuator)
            device_id = ACTUATOR_DEVICE_IDS.get(actuator, actuator)
            if row is None:
                return ActuatorStatusItemOut(
                    actuator=actuator,
                    device_id=device_id,
                    label=label,
                    is_on=False,
                    state="off",
                    intensity=0,
                    pwm_duty=0,
                    angle=0 if actuator == "servo" else None,
                    source="default",
                )
            remaining_sec: Optional[float] = None
            if row.is_on and row.auto_off_at is not None:
                remaining_sec = round(max(0.0, (row.auto_off_at - now).total_seconds()), 2)
            return ActuatorStatusItemOut(
                actuator=actuator,
                device_id=device_id,
                label=label,
                is_on=row.is_on,
                state="on" if row.is_on else "off",
                intensity=row.intensity,
                pwm_duty=row.pwm_duty,
                angle=round(row.intensity * 180 / 100) if actuator == "servo" else None,
                duration_sec=row.duration_sec,
                remaining_sec=remaining_sec,
                source=row.source,
                command_status=(
                    cmd_statuses.get(row.last_command_id)
                    if row.last_command_id is not None
                    else None
                ),
                updated_at=row.updated_at,
            )

        fan_item = _build_item("fan")
        pump1_item = _build_item("pump_1")
        pump2_item = _build_item("pump_2")
        servo_item = _build_item("servo")
        extras = {
            name: _build_item(name)
            for name in sorted(state_map.keys())
            if name not in PRIMARY_ACTUATORS
        }
        return DeviceActuatorStatusOut(
            device_code=device.device_code,
            is_online=device.is_online,
            care_mode=care_mode,
            fan=fan_item,
            pump_1=pump1_item,
            pump_2=pump2_item,
            servo=servo_item,
            by_id={
                "fan-01": fan_item,
                "pump-01": pump1_item,
                "spray-01": pump2_item,
                "servo-01": servo_item,
            },
            other_actuators=extras,
            server_time=now,
        )

    def process_camera_upload(
        self,
        db: Session,
        device: Device,
        image_bytes: bytes,
        filename: str = "capture.jpg",
        camera_source: str = "usb_external",
        camera_index: Optional[int] = None,
    ) -> VisionAnalysisOut:
        """Save an ESP32-CAM frame, analyze growth stage & leaf health, and log to MySQL."""
        settings = get_settings()
        device.is_online = True
        device.last_seen_at = utcnow()

        ext = Path(filename).suffix.lower() or ".jpg"
        if ext not in {".jpg", ".jpeg", ".png", ".webp"}:
            ext = ".jpg"

        rel_dir = Path(device.device_code)
        target_dir = settings.upload_path / rel_dir
        target_dir.mkdir(parents=True, exist_ok=True)
        unique_name = f"{utcnow().strftime('%Y%m%d_%H%M%S')}_{uuid4().hex[:8]}{ext}"
        full_path = target_dir / unique_name
        full_path.write_bytes(image_bytes)

        plant_age_days: Optional[int] = None
        plant: Optional[Plant] = None
        if device.plant_id is not None:
            plant = db.get(Plant, device.plant_id)
            if plant is not None:
                plant_age_days = max(0, (date.today() - plant.planted_at).days)

        metrics = self.vision_analyzer.analyze_image(full_path, plant_age_days=plant_age_days)
        stored_rel_path = str((rel_dir / unique_name).as_posix())

        capture = CameraCapture(
            device_id=device.id,
            plant_id=device.plant_id,
            image_path=stored_rel_path,
            predicted_stage=metrics.predicted_stage,
            stage_confidence=metrics.stage_confidence,
            health_status=metrics.health_status,
            health_score=metrics.health_score,
            green_ratio=metrics.green_ratio,
            yellow_ratio=metrics.yellow_ratio,
            brown_ratio=metrics.brown_ratio,
            ai_summary=metrics.ai_summary,
        )
        db.add(capture)
        db.flush()

        if plant is not None:
            if metrics.health_status in {"disease_risk", "nutrient_deficiency"}:
                db.add(
                    CareLog(
                        plant_id=plant.id,
                        event_type="vision_health_alert",
                        severity="critical" if metrics.health_status == "disease_risk" else "warning",
                        message=metrics.ai_summary,
                    )
                )

            current_stage = db.get(GrowthStage, plant.current_stage_id) if plant.current_stage_id else None
            if (
                current_stage is not None
                and metrics.predicted_stage != current_stage.stage_code
                and metrics.stage_confidence >= 0.72
            ):
                db.add(
                    CareLog(
                        plant_id=plant.id,
                        event_type="stage_suggestion",
                        severity="info",
                        message=(
                            f"Camera AI phát hiện cây có thể đã chuyển sang giai đoạn '{metrics.predicted_stage}' "
                            f"(tin cậy {metrics.stage_confidence * 100:.0f}%, hiện tại: '{current_stage.stage_code}')."
                        ),
                    )
                )

        db.commit()

        return VisionAnalysisOut(
            capture_id=capture.id,
            image_path=stored_rel_path,
            image_url=f"/captures/{stored_rel_path}",
            camera_source=camera_source,
            camera_index=camera_index,
            predicted_stage=metrics.predicted_stage,
            stage_confidence=metrics.stage_confidence,
            health_status=metrics.health_status,
            health_score=metrics.health_score,
            green_ratio=metrics.green_ratio,
            yellow_ratio=metrics.yellow_ratio,
            brown_ratio=metrics.brown_ratio,
            canopy_coverage=metrics.canopy_coverage,
            backend_engine=metrics.backend_engine,
            stage_detections=metrics.stage_detections,
            health_detections=metrics.health_detections,
            ai_summary=metrics.ai_summary,
        )


@lru_cache
def get_care_service() -> CareService:
    return CareService()
