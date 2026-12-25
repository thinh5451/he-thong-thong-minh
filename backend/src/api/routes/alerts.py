"""Alert feed and real-time SSE alert push endpoints for Web HMI."""

from __future__ import annotations

import asyncio
import json
from typing import AsyncIterator, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from src.core.database import get_db
from src.models.entities import Device
from src.schemas.sensor import AlertFeedOut
from src.services.alert_service import build_alert_feed
from src.services.ws_manager import ws_manager

router = APIRouter(prefix="/alerts", tags=["Alerts & Notifications"])


@router.get("", response_model=AlertFeedOut)
def get_alerts(
    device_code: str = Query(default="esp32-node-01", description="Mã thiết bị ESP32 cần lấy cảnh báo"),
    severity: Optional[Literal["info", "warning", "critical"]] = Query(
        default=None,
        description="Lọc theo mức độ cảnh báo: info, warning, critical.",
    ),
    limit: int = Query(default=30, ge=1, le=200),
    db: Session = Depends(get_db),
) -> AlertFeedOut:
    """Trả về các cảnh báo vượt ngưỡng môi trường hiện tại và nhật ký cảnh báo gần nhất."""
    device = db.scalar(select(Device).where(Device.device_code == device_code))
    if device is None:
        raise HTTPException(status_code=404, detail=f"Device '{device_code}' not found.")
    return build_alert_feed(db, device, severity=severity, limit=limit)


@router.get(
    "/stream",
    responses={
        200: {
            "description": "Luồng SSE đẩy thông báo cảnh báo realtime lên Web HMI (`event: alert`).",
            "content": {
                "text/event-stream": {
                    "schema": {"type": "string"},
                }
            },
        }
    },
)
async def stream_alerts(
    device_code: str = Query(default="esp32-node-01", description="Mã thiết bị ESP32 theo dõi cảnh báo"),
    severity: Optional[Literal["info", "warning", "critical"]] = Query(
        default=None,
        description="Lọc theo mức độ: info, warning, critical.",
    ),
    heartbeat_sec: float = Query(default=15.0, ge=1.0, le=60.0),
    max_events: Optional[int] = Query(default=None, ge=1, le=1000),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    """SSE stream đẩy thông báo cảnh báo môi trường, cảm biến lỗi và bệnh lá AI theo thời gian thực."""
    device = db.scalar(select(Device).where(Device.device_code == device_code))
    if device is None:
        raise HTTPException(status_code=404, detail=f"Device '{device_code}' not found.")

    initial_feed = build_alert_feed(db, device, severity=severity, limit=15)
    queue = ws_manager.subscribe_alerts(device.device_code)

    async def _alert_stream() -> AsyncIterator[str]:
        sent_events = 0
        try:
            yield f"event: alert\ndata: {initial_feed.model_dump_json()}\n\n"
            sent_events += 1

            while max_events is None or sent_events < max_events:
                try:
                    payload = await asyncio.wait_for(queue.get(), timeout=heartbeat_sec)
                    if severity is not None:
                        filtered_active = [
                            item for item in payload.get("active_alerts", []) if item.get("severity") == severity
                        ]
                        if not filtered_active:
                            continue
                        payload = {
                            **payload,
                            "active_alerts": filtered_active,
                        }
                    yield (
                        "event: alert\n"
                        f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"
                    )
                    sent_events += 1
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
        finally:
            ws_manager.unsubscribe_alerts(device.device_code, queue)

    return StreamingResponse(
        _alert_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
