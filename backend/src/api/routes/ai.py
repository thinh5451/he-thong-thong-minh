"""Real-time AI monitoring, simulation prediction, and live USB vision scan endpoints."""

from __future__ import annotations

import asyncio
import json
from typing import AsyncIterator, Optional, Union

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from src.ai.care_predictor import CareInput
from src.core.database import get_db
from src.models.entities import Device, Plant
from src.schemas.ai import (
    AIMonitoringRealtimeOut,
    CareDecisionOut,
    CarePredictionRequest,
    VisionAnalysisOut,
)
from src.services.ai_monitoring_service import build_ai_monitoring_snapshot, publish_ai_monitoring
from src.services.alert_service import publish_live_alerts
from src.services.care_service import get_care_service
from src.services.usb_camera_service import (
    DefaultCameraBlockedError,
    UsbCameraUnavailableError,
    get_usb_camera_service,
)
from src.services.ws_manager import ws_manager

router = APIRouter(prefix="/ai", tags=["AI Realtime Monitoring"])


@router.get(
    "/realtime",
    response_model=AIMonitoringRealtimeOut,
    responses={
        200: {
            "description": "Trạng thái giám sát AI thời gian thực (JSON hoặc SSE text/event-stream).",
            "content": {
                "application/json": {},
                "text/event-stream": {"schema": {"type": "string"}},
            },
        }
    },
)
async def get_ai_realtime_monitoring(
    request: Request,
    device_code: str = Query(default="esp32-node-01", description="Mã thiết bị ESP32 cần giám sát AI"),
    stream: Optional[bool] = Query(
        default=None,
        description="Bật SSE stream realtime (`text/event-stream`). Tự động bật khi Accept chứa `text/event-stream`.",
    ),
    heartbeat_sec: float = Query(default=15.0, ge=1.0, le=60.0),
    max_events: Optional[int] = Query(default=None, ge=1, le=1000),
    db: Session = Depends(get_db),
) -> Union[AIMonitoringRealtimeOut, StreamingResponse]:
    """Lấy kết quả giám sát thời gian thực tổng hợp từ AI (RandomForest + Anomaly AI + Vision AI)."""
    device = db.scalar(select(Device).where(Device.device_code == device_code))
    if device is None:
        raise HTTPException(status_code=404, detail=f"Device '{device_code}' not found.")

    initial_snapshot = build_ai_monitoring_snapshot(db, device)
    accept_header = request.headers.get("accept", "").lower()
    wants_stream = stream if stream is not None else ("text/event-stream" in accept_header)
    if not wants_stream:
        return initial_snapshot

    queue = ws_manager.subscribe_ai_monitoring(device.device_code)

    async def _ai_stream() -> AsyncIterator[str]:
        sent_events = 0
        try:
            yield f"event: ai_monitoring\ndata: {initial_snapshot.model_dump_json()}\n\n"
            sent_events += 1

            while max_events is None or sent_events < max_events:
                try:
                    payload = await asyncio.wait_for(queue.get(), timeout=heartbeat_sec)
                    yield (
                        "event: ai_monitoring\n"
                        f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"
                    )
                    sent_events += 1
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
        finally:
            ws_manager.unsubscribe_ai_monitoring(device.device_code, queue)

    return StreamingResponse(
        _ai_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/predict", response_model=CareDecisionOut)
def run_ai_care_simulation(
    payload: CarePredictionRequest,
    db: Session = Depends(get_db),
) -> CareDecisionOut:
    """Chạy thử dự đoán AI chăm sóc theo giai đoạn (phục vụ tab Bộ não AI & Giả lập trên HMI)."""
    plant = db.get(Plant, payload.plant_id)
    if plant is None:
        raise HTTPException(status_code=404, detail=f"Plant #{payload.plant_id} not found.")

    care_service = get_care_service()
    thresholds = care_service.resolve_plant_thresholds(db, plant)
    return care_service.care_predictor.predict(
        CareInput(
            soil_moisture=payload.soil_moisture,
            temperature=payload.temperature,
            air_humidity=payload.air_humidity,
            light_intensity=payload.light_intensity,
            thresholds=thresholds,
            plant_health_score=payload.plant_health_score,
        )
    )


@router.post("/vision/scan", response_model=VisionAnalysisOut)
async def scan_plant_vision_now(
    device_code: str = Query(default="esp32-node-01"),
    camera_index: Optional[int] = Query(default=None, description="Camera USB ngoài (>= 1)"),
    db: Session = Depends(get_db),
) -> VisionAnalysisOut:
    """Chụp và quét Vision AI tức thời từ camera USB ngoài, đẩy kết quả lên AI Monitoring & Cảnh báo."""
    device = db.scalar(select(Device).where(Device.device_code == device_code))
    if device is None:
        raise HTTPException(status_code=404, detail=f"Device '{device_code}' not found.")

    usb_service = get_usb_camera_service()
    try:
        used_index, jpg_bytes = usb_service.capture_jpeg(camera_index=camera_index)
    except DefaultCameraBlockedError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except UsbCameraUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    result = get_care_service().process_camera_upload(
        db=db,
        device=device,
        image_bytes=jpg_bytes,
        filename=f"ai_scan_cam_{used_index}.jpg",
        camera_source="usb_external",
        camera_index=used_index,
    )
    await ws_manager.broadcast_dashboard(
        {
            "event": "camera_analysis",
            "data": {
                "device_code": device.device_code,
                "plant_id": device.plant_id,
                **result.model_dump(mode="json"),
            },
        }
    )
    await publish_ai_monitoring(db, device)
    if result.health_status in {"disease_risk", "nutrient_deficiency"}:
        await publish_live_alerts(db, device)
    return result
