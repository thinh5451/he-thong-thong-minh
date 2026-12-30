"""Sensor telemetry ingestion (from ESP32) and retrieval endpoints (for Web FE)."""

import asyncio
import json
from typing import AsyncIterator, Optional, Union

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from fastapi.responses import StreamingResponse
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from src.core.config import get_settings
from src.core.database import get_db
from src.models.entities import Device, GrowthStage, Plant, SensorReading
from src.schemas.esp32 import ESP32TelemetryIn, ESP32TelemetryResponse
from src.schemas.sensor import EnvironmentRealtimeOut, SensorLatestOut, SensorReadingOut
from src.services.ai_monitoring_service import publish_ai_monitoring
from src.services.alert_service import publish_live_alerts
from src.services.care_service import get_care_service
from src.services.ws_manager import ws_manager

router = APIRouter(prefix="/sensors", tags=["Sensors"])


def _resolve_device(
    db: Session, device_code: str, x_device_key: Optional[str]
) -> Device:
    device = db.scalar(select(Device).where(Device.device_code == device_code))
    if device is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Device '{device_code}' is not registered.",
        )
    settings = get_settings()
    if settings.require_device_api_key and (not x_device_key or x_device_key != device.api_key):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing X-Device-Key header.",
        )
    return device


@router.post("/telemetry", response_model=ESP32TelemetryResponse)
async def receive_sensor_telemetry(
    payload: ESP32TelemetryIn,
    x_device_key: Optional[str] = Header(default=None, alias="X-Device-Key"),
    db: Session = Depends(get_db),
) -> ESP32TelemetryResponse:
    """Receive sensor readings (soil moisture, AHT20 temp/humidity, BH1750 light) from ESP32."""
    device = _resolve_device(db, payload.device_code, x_device_key)
    care_service = get_care_service()
    result = care_service.ingest_telemetry(db, device, payload)
    env_snapshot = care_service.get_environment_snapshot(db, device)
    actuator_snapshot = care_service.get_actuator_status(db, device)

    await ws_manager.publish_environment(
        device.device_code, env_snapshot.model_dump(mode="json")
    )
    await ws_manager.publish_actuator_status(
        device.device_code, actuator_snapshot.model_dump(mode="json")
    )

    await ws_manager.broadcast_dashboard(
        {
            "event": "telemetry",
            "data": {
                "device_code": device.device_code,
                "plant_id": device.plant_id,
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

    if result.commands:
        for cmd in result.commands:
            await ws_manager.broadcast_dashboard(
                {
                    "event": "action_history",
                    "data": {
                        "id": cmd.id,
                        "device_id": device.id,
                        "device_code": device.device_code,
                        "plant_id": device.plant_id,
                        "actuator": cmd.actuator,
                        "action": cmd.action,
                        "duration_sec": cmd.duration_sec,
                        "source": cmd.source,
                        "status": cmd.status,
                        "reason": cmd.reason,
                        "created_at": cmd.created_at.isoformat(),
                    },
                }
            )
        await ws_manager.send_to_device(
            device.device_code,
            {
                "event": "commands",
                "commands": [c.model_dump(mode="json") for c in result.commands],
            },
        )
    await publish_live_alerts(db, device)
    await publish_ai_monitoring(db, device)
    return result


@router.get(
    "/realtime",
    response_model=EnvironmentRealtimeOut,
    responses={
        200: {
            "description": "Thông số môi trường realtime (JSON hoặc SSE text/event-stream).",
            "content": {
                "application/json": {},
                "text/event-stream": {
                    "schema": {"type": "string"},
                    "example": "event: environment\ndata: {\"device_code\":\"esp32-node-01\",\"temperature\":27.4,\"air_humidity\":68.0,\"light_intensity\":420.0,\"soil_moisture\":58.5}\n\n",
                },
            },
        }
    },
)
async def get_realtime_environment(
    request: Request,
    device_code: str = Query(default="esp32-node-01", description="Mã thiết bị ESP32 cần lấy thông số"),
    stream: Optional[bool] = Query(
        default=None,
        description="Bật SSE stream realtime (`text/event-stream`). Tự động bật khi header `Accept` chứa `text/event-stream`.",
    ),
    stale_after_sec: float = Query(
        default=60.0,
        ge=5.0,
        le=3600.0,
        description="Ngưỡng giây để đánh dấu dữ liệu còn tươi (`is_realtime=true`).",
    ),
    heartbeat_sec: float = Query(
        default=15.0,
        ge=1.0,
        le=60.0,
        description="Chu kỳ gửi comment keepalive khi giữ kết nối SSE.",
    ),
    max_events: Optional[int] = Query(
        default=None,
        ge=1,
        le=1000,
        description="Giới hạn số sự kiện SSE trả về trước khi đóng luồng (mặc định không giới hạn).",
    ),
    db: Session = Depends(get_db),
) -> Union[EnvironmentRealtimeOut, StreamingResponse]:
    """Lấy thông số môi trường realtime (nhiệt độ, độ ẩm không khí, ánh sáng, độ ẩm đất) qua JSON hoặc SSE stream."""
    device = db.scalar(select(Device).where(Device.device_code == device_code))
    if device is None:
        raise HTTPException(status_code=404, detail=f"Device '{device_code}' not found.")

    initial_snapshot = get_care_service().get_environment_snapshot(
        db, device, stale_after_sec=stale_after_sec
    )

    accept_header = request.headers.get("accept", "").lower()
    wants_stream = stream if stream is not None else ("text/event-stream" in accept_header)
    if not wants_stream:
        return initial_snapshot

    # Subscribe before entering the async generator so no telemetry event is missed between snapshot and stream start.
    queue = ws_manager.subscribe_environment(device.device_code)

    async def _event_stream() -> AsyncIterator[str]:
        sent_events = 0
        try:
            yield f"event: environment\ndata: {initial_snapshot.model_dump_json()}\n\n"
            sent_events += 1

            while max_events is None or sent_events < max_events:
                try:
                    payload = await asyncio.wait_for(queue.get(), timeout=heartbeat_sec)
                    yield (
                        "event: environment\n"
                        f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"
                    )
                    sent_events += 1
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
        finally:
            ws_manager.unsubscribe_environment(device.device_code, queue)

    return StreamingResponse(
        _event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/latest", response_model=SensorLatestOut)
def get_latest_sensor_reading(
    device_code: str = Query(default="esp32-node-01"),
    db: Session = Depends(get_db),
) -> SensorLatestOut:
    """Return the most recent sensor reading and plant growth stage for Web cards."""
    device = db.scalar(select(Device).where(Device.device_code == device_code))
    if device is None:
        raise HTTPException(status_code=404, detail=f"Device '{device_code}' not found.")

    latest = db.scalar(
        select(SensorReading)
        .where(SensorReading.device_id == device.id)
        .order_by(desc(SensorReading.recorded_at), desc(SensorReading.id))
        .limit(1)
    )

    plant_name: Optional[str] = None
    stage_code: Optional[str] = None
    stage_name: Optional[str] = None
    if device.plant_id is not None:
        plant = db.get(Plant, device.plant_id)
        if plant is not None:
            plant_name = plant.name
            if plant.current_stage_id is not None:
                stage = db.get(GrowthStage, plant.current_stage_id)
                if stage is not None:
                    stage_code = stage.stage_code
                    stage_name = stage.stage_name

    return SensorLatestOut(
        reading=SensorReadingOut.model_validate(latest) if latest else None,
        device_code=device.device_code,
        is_online=device.is_online,
        plant_id=device.plant_id,
        plant_name=plant_name,
        stage_code=stage_code,
        stage_name=stage_name,
    )


@router.get("/readings", response_model=list[SensorReadingOut])
def list_sensor_readings(
    device_code: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=500),
    db: Session = Depends(get_db),
) -> list[SensorReadingOut]:
    """Return historical sensor readings for Web charts and tables."""
    stmt = (
        select(SensorReading)
        .order_by(desc(SensorReading.recorded_at), desc(SensorReading.id))
        .limit(limit)
    )
    if device_code is not None:
        device = db.scalar(select(Device).where(Device.device_code == device_code))
        if device is None:
            return []
        stmt = stmt.where(SensorReading.device_id == device.id)

    rows = db.scalars(stmt).all()
    return [SensorReadingOut.model_validate(r) for r in rows]
