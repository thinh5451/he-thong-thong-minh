"""WebSocket endpoints for real-time ESP32 communication and dashboard streaming."""

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect, status
from sqlalchemy import select

from src.core.config import get_settings
from src.core.database import SessionLocal
from src.models.entities import Device, utcnow
from src.schemas.esp32 import ESP32TelemetryIn
from src.services.ai_monitoring_service import build_ai_monitoring_snapshot
from src.services.alert_service import build_alert_feed
from src.services.care_service import get_care_service
from src.services.ws_manager import ws_manager

router = APIRouter(tags=["WebSocket"])


@router.websocket("/ws/esp32/{device_code}")
async def esp32_websocket(
    websocket: WebSocket,
    device_code: str,
    api_key: str | None = Query(default=None),
) -> None:
    """Bidirectional WebSocket channel for ESP32 telemetry streaming & instant commands."""
    settings = get_settings()
    with SessionLocal() as db:
        device = db.scalar(select(Device).where(Device.device_code == device_code))
        if device is None:
            await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason="Unknown device")
            return
        if settings.require_device_api_key and api_key != device.api_key:
            await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason="Invalid API key")
            return
        device.is_online = True
        device.last_seen_at = utcnow()
        db.commit()

    await ws_manager.connect_device(device_code, websocket)
    try:
        while True:
            data = await websocket.receive_json()
            msg_type = data.get("type", "telemetry")
            if msg_type == "ping":
                await websocket.send_json({"type": "pong"})
                continue

            if msg_type == "telemetry":
                data.setdefault("device_code", device_code)
                payload = ESP32TelemetryIn(**data)
                with SessionLocal() as db:
                    device = db.scalar(select(Device).where(Device.device_code == device_code))
                    if device is None:
                        break
                    care_service = get_care_service()
                    result = care_service.ingest_telemetry(db, device, payload)
                    env_snapshot = care_service.get_environment_snapshot(db, device)
                    actuator_snapshot = care_service.get_actuator_status(db, device)
                    alert_feed = build_alert_feed(db, device, limit=10)
                    ai_snapshot = build_ai_monitoring_snapshot(db, device)

                await ws_manager.publish_environment(
                    device_code, env_snapshot.model_dump(mode="json")
                )
                await ws_manager.publish_actuator_status(
                    device_code, actuator_snapshot.model_dump(mode="json")
                )
                await websocket.send_json(
                    {
                        "type": "telemetry_ack",
                        "data": result.model_dump(mode="json"),
                    }
                )
                await ws_manager.broadcast_dashboard(
                    {
                        "event": "telemetry",
                        "data": {
                            "device_code": device_code,
                            "plant_id": result.plant_id,
                            "soil_moisture": payload.soil_moisture,
                            "temperature": payload.temperature,
                            "air_humidity": payload.air_humidity,
                            "light_intensity": payload.light_intensity,
                            "stage_code": result.stage_code,
                            "is_anomaly": result.is_anomaly,
                            "anomaly_reason": result.anomaly_reason,
                            "ai_summary": result.ai_summary,
                            "commands": [c.model_dump(mode="json") for c in result.commands],
                        },
                    }
                )
                if alert_feed.active_alerts:
                    alert_payload = alert_feed.model_dump(mode="json")
                    await ws_manager.publish_alerts(device_code, alert_payload)
                    await ws_manager.broadcast_dashboard(
                        {"event": "alert", "data": alert_payload}
                    )
                ai_payload = ai_snapshot.model_dump(mode="json")
                await ws_manager.publish_ai_monitoring(device_code, ai_payload)
                await ws_manager.broadcast_dashboard(
                    {"event": "ai_monitoring", "data": ai_payload}
                )
    except WebSocketDisconnect:
        ws_manager.disconnect_device(device_code)
        with SessionLocal() as db:
            device = db.scalar(select(Device).where(Device.device_code == device_code))
            if device is not None:
                device.is_online = False
                db.commit()


@router.websocket("/ws/dashboard")
async def dashboard_websocket(websocket: WebSocket) -> None:
    """WebSocket stream for web/mobile dashboards monitoring sensors & AI events."""
    await ws_manager.connect_dashboard(websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        ws_manager.disconnect_dashboard(websocket)
