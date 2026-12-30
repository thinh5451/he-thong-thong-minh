"""Environmental threshold & care-log alert evaluation and push helpers."""

from __future__ import annotations

from typing import Optional

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from src.models.entities import CareLog, Device, SensorReading, utcnow
from src.schemas.sensor import AlertFeedOut, AlertOut, EnvironmentRealtimeOut
from src.services.care_service import get_care_service
from src.services.ws_manager import ws_manager

METRIC_LABELS_VI: dict[str, tuple[str, str]] = {
    "temperature": ("Nhiệt độ không khí", "°C"),
    "air_humidity": ("Độ ẩm không khí", "%"),
    "light_intensity": ("Cường độ ánh sáng", "lux"),
    "soil_moisture": ("Độ ẩm đất", "%"),
}

# Nhãn mô tả trực tiếp nhu cầu/tình trạng của cây theo từng thông số & chiều vượt ngưỡng
METRIC_NEED_LABELS_VI: dict[str, dict[str, tuple[str, str]]] = {
    "soil_moisture": {
        "low": ("THIẾU NƯỚC", "Cây đang thiếu nước (cần tưới)"),
        "high": ("NGẬP ÚNG", "Đất quá ẩm / nguy cơ ngập úng"),
        "near_low": ("SẮP THIẾU NƯỚC", "Đất sắp khô (chuẩn bị tưới)"),
        "near_high": ("SẮP QUÁ ẨM", "Đất sắp quá ẩm (giảm tưới)"),
    },
    "temperature": {
        "low": ("QUÁ LẠNH", "Nhiệt độ quá thấp (cây bị lạnh)"),
        "high": ("QUÁ NÓNG", "Nhiệt độ quá cao (cần làm mát)"),
        "near_low": ("HƠI LẠNH", "Nhiệt độ hơi thấp"),
        "near_high": ("HƠI NÓNG", "Nhiệt độ hơi cao (nên bật quạt)"),
    },
    "air_humidity": {
        "low": ("KHÔNG KHÍ KHÔ", "Không khí khô (cần tăng ẩm)"),
        "high": ("ẨM QUÁ CAO", "Độ ẩm quá cao (cần thông gió)"),
        "near_low": ("HƠI KHÔ", "Không khí hơi khô"),
        "near_high": ("HƠI ẨM", "Không khí hơi ẩm"),
    },
    "light_intensity": {
        "low": ("THIẾU SÁNG", "Cây đang thiếu ánh sáng"),
        "high": ("NẮNG GẮT", "Ánh sáng quá mạnh (cần che mát)"),
        "near_low": ("HƠI THIẾU SÁNG", "Ánh sáng hơi yếu"),
        "near_high": ("HƠI NẮNG GẮT", "Ánh sáng hơi mạnh"),
    },
}

CARELOG_TITLES_VI: dict[str, str] = {
    "sensor_anomaly": "Cảm biến bất thường",
    "vision_health_alert": "Cảnh báo sức khỏe lá (Camera AI)",
    "stage_suggestion": "Gợi ý chuyển giai đoạn sinh trưởng",
    "command_failed": "Lỗi thực thi thiết bị",
    "emergency_stop": "DỪNG KHẨN CẤP (E-STOP)",
}


def evaluate_environment_alerts(env: EnvironmentRealtimeOut) -> list[AlertOut]:
    """Derive active threshold & anomaly alerts from the current environmental snapshot."""
    alerts: list[AlertOut] = []
    now = env.server_time

    if env.is_anomaly:
        alerts.append(
            AlertOut(
                id=f"anomaly-{env.device_code}",
                device_code=env.device_code,
                plant_id=env.plant_id,
                event_type="sensor_anomaly",
                severity="critical",
                metric="sensor",
                status_label="BẤT THƯỜNG",
                title="Phát hiện số đo cảm biến bất thường",
                message=env.anomaly_reason or "Giá trị cảm biến vượt dải vật lý hoặc biến động đột ngột.",
                created_at=env.recorded_at or now,
            )
        )

    if env.has_data and env.optimal_ranges is not None:
        checks = (
            ("temperature", env.temperature, env.optimal_ranges.temperature),
            ("air_humidity", env.air_humidity, env.optimal_ranges.air_humidity),
            ("light_intensity", env.light_intensity, env.optimal_ranges.light_intensity),
            ("soil_moisture", env.soil_moisture, env.optimal_ranges.soil_moisture),
        )
        for metric_key, value, rng in checks:
            if value is None:
                continue
            label_vi, unit = METRIC_LABELS_VI[metric_key]
            span = max(1e-6, rng.max - rng.min)
            near_margin = span * 0.10

            if value < rng.min or value > rng.max:
                is_low = value < rng.min
                direction = "thấp hơn" if is_low else "cao hơn"
                need_label, need_title = METRIC_NEED_LABELS_VI[metric_key]["low" if is_low else "high"]
                alerts.append(
                    AlertOut(
                        id=f"threshold-{env.device_code}-{metric_key}",
                        device_code=env.device_code,
                        plant_id=env.plant_id,
                        event_type="threshold_exceeded",
                        severity="critical",
                        metric=metric_key,
                        status_label=need_label,
                        current_value=round(value, 2),
                        min_threshold=rng.min,
                        max_threshold=rng.max,
                        unit=unit,
                        title=need_title,
                        message=(
                            f"{label_vi} hiện tại {value:.1f}{unit} {direction} ngưỡng tối ưu "
                            f"({rng.min:.1f}–{rng.max:.1f}{unit}, giai đoạn {env.stage_code or 'hiện tại'})."
                        ),
                        created_at=env.recorded_at or now,
                    )
                )
            elif value <= rng.min + near_margin or value >= rng.max - near_margin:
                is_low = value <= rng.min + near_margin
                need_label, need_title = METRIC_NEED_LABELS_VI[metric_key]["near_low" if is_low else "near_high"]
                alerts.append(
                    AlertOut(
                        id=f"warning-{env.device_code}-{metric_key}",
                        device_code=env.device_code,
                        plant_id=env.plant_id,
                        event_type="threshold_warning",
                        severity="warning",
                        metric=metric_key,
                        status_label=need_label,
                        current_value=round(value, 2),
                        min_threshold=rng.min,
                        max_threshold=rng.max,
                        unit=unit,
                        title=need_title,
                        message=(
                            f"{label_vi} hiện tại {value:.1f}{unit} đang sát ngưỡng cho phép "
                            f"({rng.min:.1f}–{rng.max:.1f}{unit})."
                        ),
                        created_at=env.recorded_at or now,
                    )
                )

    return alerts


def build_alert_feed(
    db: Session,
    device: Device,
    severity: Optional[str] = None,
    limit: int = 30,
    reading: Optional[SensorReading] = None,
) -> AlertFeedOut:
    """Build combined active threshold alerts + CareLog alert history for a device."""
    env = get_care_service().get_environment_snapshot(db, device, reading=reading)
    active = evaluate_environment_alerts(env)

    history: list[AlertOut] = []
    if device.plant_id is not None:
        stmt = (
            select(CareLog)
            .where(CareLog.plant_id == device.plant_id)
            .order_by(desc(CareLog.created_at), desc(CareLog.id))
            .limit(limit)
        )
        if severity is not None:
            stmt = stmt.where(CareLog.severity == severity)
        logs = db.scalars(stmt).all()
        for log in logs:
            sev = log.severity if log.severity in {"info", "warning", "critical"} else "info"
            status_label = "NGUY HIỂM" if sev == "critical" else ("CẢNH BÁO" if sev == "warning" else "THÔNG TIN")
            history.append(
                AlertOut(
                    id=f"carelog-{log.id}",
                    device_code=device.device_code,
                    plant_id=log.plant_id,
                    event_type=log.event_type,
                    severity=sev,  # type: ignore[arg-type]
                    status_label=status_label,
                    title=CARELOG_TITLES_VI.get(log.event_type, log.event_type),
                    message=log.message,
                    created_at=log.created_at,
                )
            )

    if severity is not None:
        active = [a for a in active if a.severity == severity]

    counts = {
        "critical": sum(1 for a in active if a.severity == "critical"),
        "warning": sum(1 for a in active if a.severity == "warning"),
        "info": sum(1 for a in active if a.severity == "info"),
        "total_active": len(active),
    }
    return AlertFeedOut(
        device_code=device.device_code,
        active_alerts=active,
        history=history,
        counts=counts,
        server_time=utcnow(),
    )


async def publish_live_alerts(db: Session, device: Device) -> AlertFeedOut:
    """Evaluate active alerts and push to SSE `/alerts/stream` and `/ws/dashboard`."""
    feed = build_alert_feed(db, device, limit=10)
    if feed.active_alerts:
        payload = feed.model_dump(mode="json")
        await ws_manager.publish_alerts(device.device_code, payload)
        await ws_manager.broadcast_dashboard({"event": "alert", "data": payload})
    return feed


def publish_live_alerts_threadsafe(db: Session, device: Device) -> AlertFeedOut:
    """Thread-safe variant for USB Serial and MQTT worker threads."""
    feed = build_alert_feed(db, device, limit=10)
    if feed.active_alerts:
        payload = feed.model_dump(mode="json")
        ws_manager.publish_alerts_threadsafe(device.device_code, payload)
        ws_manager.broadcast_dashboard_threadsafe({"event": "alert", "data": payload})
    return feed
