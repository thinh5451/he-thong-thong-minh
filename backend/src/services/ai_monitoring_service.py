"""Real-time AI monitoring aggregator combining Care AI, Anomaly AI, and Vision AI."""

from __future__ import annotations

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from src.models.entities import AIPrediction, CameraCapture, Device, Plant, utcnow
from src.schemas.ai import (
    AIEnvironmentSummaryOut,
    AILatestCareOut,
    AILatestVisionOut,
    AIMonitoringRealtimeOut,
)
from src.services.alert_service import evaluate_environment_alerts
from src.services.care_service import get_care_service
from src.services.ws_manager import ws_manager


def build_ai_monitoring_snapshot(db: Session, device: Device) -> AIMonitoringRealtimeOut:
    """Build a unified real-time AI monitoring state for a plant/device."""
    care_service = get_care_service()
    env = care_service.get_environment_snapshot(db, device)
    alerts = evaluate_environment_alerts(env)

    care_mode = None
    if device.plant_id is not None:
        plant = db.get(Plant, device.plant_id)
        if plant is not None:
            care_mode = plant.care_mode

    latest_pred = (
        db.scalar(
            select(AIPrediction)
            .where(AIPrediction.plant_id == device.plant_id)
            .order_by(desc(AIPrediction.created_at), desc(AIPrediction.id))
            .limit(1)
        )
        if device.plant_id is not None
        else None
    )

    latest_capture = db.scalar(
        select(CameraCapture)
        .where(CameraCapture.device_id == device.id)
        .order_by(desc(CameraCapture.captured_at), desc(CameraCapture.id))
        .limit(1)
    )

    env_summary = AIEnvironmentSummaryOut(
        temperature=env.temperature,
        air_humidity=env.air_humidity,
        light_intensity=env.light_intensity,
        soil_moisture=env.soil_moisture,
        is_anomaly=env.is_anomaly,
        anomaly_reason=env.anomaly_reason,
        recorded_at=env.recorded_at,
        age_seconds=env.age_seconds,
    )

    care_ai = (
        AILatestCareOut(
            prediction_id=latest_pred.id,
            stage_code=latest_pred.stage_code,
            should_water=latest_pred.should_water,
            recommended_pump_sec=latest_pred.recommended_pump_sec,
            should_turn_on_fan=latest_pred.should_turn_on_fan,
            should_turn_on_light=latest_pred.should_turn_on_light,
            should_turn_on_mister=latest_pred.should_turn_on_mister,
            confidence=latest_pred.confidence,
            model_version=latest_pred.model_version,
            reasoning=latest_pred.reasoning,
            created_at=latest_pred.created_at,
        )
        if latest_pred is not None
        else AILatestCareOut(stage_code=env.stage_code)
    )

    vision_ai = (
        AILatestVisionOut(
            capture_id=latest_capture.id,
            image_url=f"/captures/{latest_capture.image_path}",
            predicted_stage=latest_capture.predicted_stage,
            stage_confidence=latest_capture.stage_confidence,
            health_status=latest_capture.health_status,
            health_score=latest_capture.health_score,
            green_ratio=latest_capture.green_ratio,
            yellow_ratio=latest_capture.yellow_ratio,
            brown_ratio=latest_capture.brown_ratio,
            ai_summary=latest_capture.ai_summary,
            captured_at=latest_capture.captured_at,
        )
        if latest_capture is not None
        else AILatestVisionOut()
    )

    # Compute unified AI plant health score & status
    base_score = float(vision_ai.health_score) if vision_ai.health_score is not None else 90.0
    critical_count = sum(1 for a in alerts if a.severity == "critical")
    warning_count = sum(1 for a in alerts if a.severity == "warning")
    overall_score = max(
        5.0,
        min(100.0, round(base_score - critical_count * 12.0 - warning_count * 4.0, 1)),
    )

    vision_bad = vision_ai.health_status in {"disease_risk", "nutrient_deficiency"}
    if env.is_anomaly or critical_count > 0 or vision_ai.health_status == "disease_risk":
        overall_status = "critical"
    elif warning_count > 0 or vision_bad or vision_ai.health_status == "mild_stress":
        overall_status = "attention"
    else:
        overall_status = "optimal"

    recommendations: list[str] = [a.message for a in alerts]
    if care_ai.reasoning and not env.is_anomaly:
        recommendations.append(care_ai.reasoning)
    if vision_ai.ai_summary and vision_ai.health_status in {
        "disease_risk",
        "nutrient_deficiency",
        "mild_stress",
    }:
        recommendations.append(vision_ai.ai_summary)

    if overall_status == "critical":
        headline = (
            f"Cảnh báo AI: phát hiện {critical_count} chỉ số/tình trạng vượt ngưỡng hoặc nguy cơ cao."
            if critical_count > 0
            else "Cảnh báo AI: phát hiện nguy cơ bệnh lá hoặc cảm biến bất thường."
        )
    elif overall_status == "attention":
        headline = "AI theo dõi: cây cần chú ý (một số chỉ số tiệm cận ngưỡng hoặc lá stress nhẹ)."
    else:
        headline = "AI giám sát: các thông số môi trường và sức khỏe cây đang ở trạng thái tối ưu."

    models_loaded = list(care_service.vision_analyzer.loaded_models)
    if (care_service.care_predictor.model_path).exists():
        models_loaded.append(care_service.care_predictor.model_path.name)

    return AIMonitoringRealtimeOut(
        device_code=device.device_code,
        is_online=device.is_online,
        plant_id=device.plant_id,
        plant_name=env.plant_name,
        care_mode=care_mode,
        stage_code=env.stage_code,
        stage_name=env.stage_name,
        overall_status=overall_status,
        overall_score=overall_score,
        ai_headline=headline,
        environment=env_summary,
        care_ai=care_ai,
        vision_ai=vision_ai,
        models_loaded=models_loaded,
        recommendations=recommendations,
        server_time=utcnow(),
    )


async def publish_ai_monitoring(db: Session, device: Device) -> AIMonitoringRealtimeOut:
    """Build and push AI realtime monitoring update to SSE & Dashboard WS."""
    snapshot = build_ai_monitoring_snapshot(db, device)
    payload = snapshot.model_dump(mode="json")
    await ws_manager.publish_ai_monitoring(device.device_code, payload)
    await ws_manager.broadcast_dashboard({"event": "ai_monitoring", "data": payload})
    return snapshot


def publish_ai_monitoring_threadsafe(db: Session, device: Device) -> AIMonitoringRealtimeOut:
    """Thread-safe AI monitoring push for USB Serial and MQTT workers."""
    snapshot = build_ai_monitoring_snapshot(db, device)
    payload = snapshot.model_dump(mode="json")
    ws_manager.publish_ai_monitoring_threadsafe(device.device_code, payload)
    ws_manager.broadcast_dashboard_threadsafe({"event": "ai_monitoring", "data": payload})
    return snapshot
