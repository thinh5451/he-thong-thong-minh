"""Actuator action triggering, fan/pump control, live actuator status, ack, and history."""

from datetime import timedelta
import asyncio
import json
from typing import AsyncIterator, Optional, Union

from fastapi import APIRouter, Body, Depends, Header, HTTPException, Query, Request, status
from fastapi.responses import StreamingResponse
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from src.core.config import get_settings
from src.core.database import get_db
from src.core.security import verify_esp32_device
from src.models.entities import CareLog, ControlCommand, Device, utcnow
from src.schemas.esp32 import ActuatorCommandOut, ESP32CommandAckIn
from src.schemas.sensor import (
    ActionHistoryOut,
    ActionTriggerIn,
    CareModeSwitchIn,
    CareModeSwitchOut,
    DeviceActuatorStatusOut,
    DeviceControlBatchIn,
    DeviceControlBatchOut,
    EmergencyStopIn,
    EmergencyStopOut,
)
from src.services.action_delay_service import (
    action_delay_scheduler,
    command_to_history_out,
    dispatch_and_broadcast_commands,
)
from src.services.ai_monitoring_service import publish_ai_monitoring
from src.services.alert_service import publish_live_alerts
from src.services.care_service import get_care_service
from src.services.ws_manager import ws_manager

router = APIRouter(prefix="/actions", tags=["Actions & History"])


@router.post("/control", response_model=DeviceControlBatchOut, status_code=status.HTTP_201_CREATED)
async def control_fan_and_pumps(
    payload: DeviceControlBatchIn,
    db: Session = Depends(get_db),
) -> DeviceControlBatchOut:
    """Bật/tắt và chỉnh cường độ (%) cho quạt (`fan`) và 2 máy bơm (`pump_1`, `pump_2`), hỗ trợ delay 3s mặc định."""
    device = db.scalar(select(Device).where(Device.device_code == payload.device_code))
    if device is None:
        raise HTTPException(status_code=404, detail=f"Device '{payload.device_code}' not found.")

    settings = get_settings()
    resolved_delay = (
        payload.delay_sec if payload.delay_sec is not None else settings.control_delay_seconds
    )

    items: list[tuple[str, str, Optional[int], Optional[int], Optional[str]]] = []
    for actuator_name in ("fan", "pump_1", "pump_2", "servo"):
        spec = getattr(payload, actuator_name)
        if spec is not None:
            items.append(
                (actuator_name, spec.action, spec.intensity, spec.duration_sec, payload.reason)
            )

    care_service = get_care_service()
    if resolved_delay > 0:
        commands = care_service.create_manual_commands(
            db,
            device,
            items,
            care_mode=payload.mode,
            apply_state_immediately=False,
        )
        history_items = await action_delay_scheduler.schedule_commands(
            device.device_code, commands, delay_sec=resolved_delay
        )
        status_out = care_service.get_actuator_status(db, device)
        execute_at = utcnow() + timedelta(seconds=resolved_delay)
    else:
        for actuator_name, _, _, _, _ in items:
            action_delay_scheduler.cancel_pending_for(device.device_code, actuator_name)
        commands = care_service.create_manual_commands(
            db,
            device,
            items,
            care_mode=payload.mode,
            apply_state_immediately=True,
        )
        history_items, status_out = await dispatch_and_broadcast_commands(db, device, commands)
        execute_at = utcnow()

    return DeviceControlBatchOut(
        device_code=device.device_code,
        scheduled_delay_sec=resolved_delay,
        execute_at=execute_at,
        commands=history_items,
        status=status_out,
    )


@router.post("/mode", response_model=CareModeSwitchOut, status_code=status.HTTP_200_OK)
async def switch_care_mode(
    payload: CareModeSwitchIn,
    db: Session = Depends(get_db),
) -> CareModeSwitchOut:
    """Chuyển chế độ vận hành (`manual` hoặc `auto` / `auto_ai`) cho thiết bị & đồng bộ về HMI."""
    device = db.scalar(select(Device).where(Device.device_code == payload.device_code))
    if device is None:
        raise HTTPException(status_code=404, detail=f"Device '{payload.device_code}' not found.")

    cancelled_count = 0
    if payload.mode == "manual":
        cancelled_count = action_delay_scheduler.cancel_device_all(device.device_code)

    settings = get_settings()
    care_service = get_care_service()
    plant_id, care_mode = care_service.set_care_mode(
        db=db,
        device=device,
        care_mode=payload.mode,
        reason=payload.reason,
    )
    status_out = care_service.get_actuator_status(db, device)
    status_payload = status_out.model_dump(mode="json")
    await ws_manager.publish_actuator_status(device.device_code, status_payload)
    await ws_manager.broadcast_dashboard(
        {
            "event": "actuator_status",
            "data": status_payload,
        }
    )
    await publish_ai_monitoring(db, device)

    msg = payload.reason or (
        f"Đã chuyển sang chế độ MANUAL (delay điều khiển {settings.control_delay_seconds:.1f}s)."
        if care_mode == "manual"
        else (
            "Đã chuyển sang chế độ AUTO (bật tự động điều khiển AI)."
            if settings.ai_auto_control_enabled
            else "Đã chuyển sang chế độ AUTO (AI giám sát & khuyến nghị; tự động kích bơm đang tắt để đảm bảo an toàn)."
        )
    )
    return CareModeSwitchOut(
        device_code=device.device_code,
        plant_id=plant_id,
        care_mode=care_mode,
        ai_auto_control_enabled=settings.ai_auto_control_enabled,
        control_delay_seconds=settings.control_delay_seconds,
        cancelled_pending_count=cancelled_count,
        status=status_out,
        message=msg,
    )


@router.post("/emergency-stop", response_model=EmergencyStopOut, status_code=status.HTTP_200_OK)
async def emergency_stop_all_actuators(
    payload: EmergencyStopIn = Body(default_factory=EmergencyStopIn),
    db: Session = Depends(get_db),
) -> EmergencyStopOut:
    """Nút E-STOP KHẨN CẤP: hủy mọi lệnh chờ delay, tắt ngay toàn bộ quạt/bơm và khóa chế độ manual."""
    device = db.scalar(select(Device).where(Device.device_code == payload.device_code))
    if device is None:
        raise HTTPException(status_code=404, detail=f"Device '{payload.device_code}' not found.")

    cancelled_count = action_delay_scheduler.cancel_device_all(device.device_code)
    commands, care_mode = get_care_service().execute_emergency_stop(
        db=db,
        device=device,
        lock_manual=payload.lock_manual,
        reason=payload.reason,
    )
    history_items, status_out = await dispatch_and_broadcast_commands(db, device, commands)
    await publish_live_alerts(db, device)
    await publish_ai_monitoring(db, device)

    msg = payload.reason or "Đã kích hoạt E-STOP KHẨN CẤP: toàn bộ quạt và máy bơm đã tắt ngay lập tức."
    return EmergencyStopOut(
        device_code=device.device_code,
        emergency_stopped=True,
        care_mode=care_mode,
        cancelled_pending_count=cancelled_count,
        commands=history_items,
        status=status_out,
        message=msg,
        triggered_at=utcnow(),
    )


@router.get(
    "/status",
    response_model=DeviceActuatorStatusOut,
    responses={
        200: {
            "description": "Trạng thái bật/tắt và cường độ (%) của quạt và 2 máy bơm (JSON hoặc SSE).",
            "content": {
                "application/json": {},
                "text/event-stream": {
                    "schema": {"type": "string"},
                },
            },
        }
    },
)
async def get_actuator_status(
    request: Request,
    device_code: str = Query(default="esp32-node-01", description="Mã thiết bị ESP32"),
    stream: Optional[bool] = Query(
        default=None,
        description="Bật SSE stream realtime (`text/event-stream`). Tự động bật khi Accept chứa `text/event-stream`.",
    ),
    heartbeat_sec: float = Query(default=15.0, ge=1.0, le=60.0),
    max_events: Optional[int] = Query(default=None, ge=1, le=1000),
    db: Session = Depends(get_db),
) -> Union[DeviceActuatorStatusOut, StreamingResponse]:
    """Nhận biết trạng thái đang mở/tắt và cường độ (%) của quạt (`fan`) và 2 máy bơm (`pump_1`, `pump_2`)."""
    device = db.scalar(select(Device).where(Device.device_code == device_code))
    if device is None:
        raise HTTPException(status_code=404, detail=f"Device '{device_code}' not found.")

    snapshot = get_care_service().get_actuator_status(db, device)
    accept_header = request.headers.get("accept", "").lower()
    wants_stream = stream if stream is not None else ("text/event-stream" in accept_header)
    if not wants_stream:
        return snapshot

    queue = ws_manager.subscribe_actuator_status(device.device_code)

    async def _status_stream() -> AsyncIterator[str]:
        sent_events = 0
        try:
            yield f"event: actuator_status\ndata: {snapshot.model_dump_json()}\n\n"
            sent_events += 1

            while max_events is None or sent_events < max_events:
                try:
                    event_payload = await asyncio.wait_for(queue.get(), timeout=heartbeat_sec)
                    yield (
                        "event: actuator_status\n"
                        f"data: {json.dumps(event_payload, ensure_ascii=False)}\n\n"
                    )
                    sent_events += 1
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
        finally:
            ws_manager.unsubscribe_actuator_status(device.device_code, queue)

    return StreamingResponse(
        _status_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/trigger", response_model=ActionHistoryOut, status_code=status.HTTP_201_CREATED)
async def trigger_action(
    payload: ActionTriggerIn,
    db: Session = Depends(get_db),
) -> ActionHistoryOut:
    """Trigger an actuator action (pump, pump_1, pump_2, fan, grow_light, mister), save history, and push to Web & ESP32."""
    device = db.scalar(select(Device).where(Device.device_code == payload.device_code))
    if device is None:
        raise HTTPException(status_code=404, detail=f"Device '{payload.device_code}' not found.")

    settings = get_settings()
    resolved_delay = (
        payload.delay_sec if payload.delay_sec is not None else settings.control_delay_seconds
    )
    care_service = get_care_service()
    items = [(payload.actuator, payload.action, payload.intensity, payload.duration_sec, payload.reason)]

    if resolved_delay > 0:
        commands = care_service.create_manual_commands(
            db, device, items, apply_state_immediately=False
        )
        history_items = await action_delay_scheduler.schedule_commands(
            device.device_code, commands, delay_sec=resolved_delay
        )
        return history_items[0]

    action_delay_scheduler.cancel_pending_for(device.device_code, payload.actuator)
    commands = care_service.create_manual_commands(
        db, device, items, apply_state_immediately=True
    )
    history_items, _ = await dispatch_and_broadcast_commands(db, device, commands)
    return history_items[0]


@router.get("/history", response_model=list[ActionHistoryOut])
def get_action_history(
    device_code: Optional[str] = Query(default=None),
    actuator: Optional[str] = Query(default=None, description="pump, fan, grow_light, mister"),
    limit: int = Query(default=50, ge=1, le=500),
    db: Session = Depends(get_db),
) -> list[ActionHistoryOut]:
    """Return history of watering/fan/actuator actions (both AI-auto and manual) for the Web UI."""
    stmt = (
        select(ControlCommand, Device.device_code)
        .join(Device, ControlCommand.device_id == Device.id)
        .order_by(desc(ControlCommand.created_at), desc(ControlCommand.id))
        .limit(limit)
    )
    if device_code is not None:
        stmt = stmt.where(Device.device_code == device_code)
    if actuator is not None:
        stmt = stmt.where(ControlCommand.actuator == actuator)

    rows = db.execute(stmt).all()
    return [command_to_history_out(cmd, code) for cmd, code in rows]


@router.get("/pending/{device_code}", response_model=list[ActuatorCommandOut])
def poll_pending_actions(
    device: Device = Depends(verify_esp32_device),
    db: Session = Depends(get_db),
) -> list[ActuatorCommandOut]:
    """Allow ESP32 to poll pending actuator commands."""
    device.is_online = True
    device.last_seen_at = utcnow()

    delayed_ids = action_delay_scheduler.delayed_command_ids(device.device_code)
    pending_stmt = select(ControlCommand).where(
        ControlCommand.device_id == device.id,
        ControlCommand.status == "pending",
    )
    if delayed_ids:
        pending_stmt = pending_stmt.where(ControlCommand.id.notin_(delayed_ids))
    pending = db.scalars(pending_stmt.order_by(ControlCommand.created_at)).all()

    out = [ActuatorCommandOut.model_validate(cmd) for cmd in pending]
    for cmd in pending:
        cmd.status = "sent"
    db.commit()
    return out


@router.post("/{command_id}/ack", response_model=ActionHistoryOut)
async def acknowledge_action(
    command_id: int,
    payload: ESP32CommandAckIn,
    x_device_code: str = Header(..., alias="X-Device-Code"),
    x_device_key: Optional[str] = Header(default=None, alias="X-Device-Key"),
    db: Session = Depends(get_db),
) -> ActionHistoryOut:
    """Confirm command execution from ESP32 and push updated status to Web dashboard."""
    device = db.scalar(select(Device).where(Device.device_code == x_device_code))
    if device is None:
        raise HTTPException(status_code=404, detail=f"Device '{x_device_code}' is not registered.")

    settings = get_settings()
    if settings.require_device_api_key and (not x_device_key or x_device_key != device.api_key):
        raise HTTPException(status_code=401, detail="Invalid or missing X-Device-Key header.")

    cmd = db.get(ControlCommand, command_id)
    if cmd is None or cmd.device_id != device.id:
        raise HTTPException(status_code=404, detail="Action command not found.")

    cmd.status = payload.status
    cmd.ack_message = payload.message
    cmd.acked_at = utcnow()
    care_service = get_care_service()
    if payload.status == "failed":
        if cmd.action == "on":
            care_service.sync_actuator_state(
                db=db,
                device=device,
                actuator=cmd.actuator,
                is_on=False,
                intensity=0,
                duration_sec=None,
                source="device_report",
                command_id=cmd.id,
            )
        if device.plant_id is not None:
            db.add(
                CareLog(
                    plant_id=device.plant_id,
                    event_type="command_failed",
                    severity="warning",
                    message=payload.message or f"Thiết bị báo lỗi khi thực thi {cmd.actuator} {cmd.action}.",
                )
            )
    db.commit()
    db.refresh(cmd)

    history_item = command_to_history_out(cmd, device.device_code)
    await ws_manager.broadcast_dashboard(
        {
            "event": "action_history",
            "data": history_item.model_dump(mode="json"),
        }
    )
    status_out = care_service.get_actuator_status(db, device)
    status_payload = status_out.model_dump(mode="json")
    await ws_manager.publish_actuator_status(device.device_code, status_payload)
    await ws_manager.broadcast_dashboard(
        {
            "event": "actuator_status",
            "data": status_payload,
        }
    )
    if payload.status == "failed":
        await publish_live_alerts(db, device)
    return history_item


@router.post("/servo", response_model=DeviceControlBatchOut, status_code=status.HTTP_201_CREATED)
async def control_servo_180(
    device_code: str = Body(default="esp32-node-01"),
    angle: Optional[int] = Body(default=None, ge=0, le=180, description="Góc quay Servo 180° (0-180 độ)"),
    action: Optional[str] = Body(default=None, description="on/off hoặc START/STOP (tùy chọn nếu truyền angle)"),
    intensity: Optional[int] = Body(default=None, ge=0, le=100, description="Cường độ 0-100% (tùy chọn)"),
    delay_sec: Optional[float] = Body(default=None, ge=0.0, le=60.0),
    reason: Optional[str] = Body(default=None, max_length=255),
    db: Session = Depends(get_db),
) -> DeviceControlBatchOut:
    """API riêng cho Web & Mobile App điều khiển nhanh Servo 180° (chân GPIO14)."""
    batch_payload = DeviceControlBatchIn(
        device_code=device_code,
        servo={
            "action": action,
            "angle": angle,
            "intensity": intensity,
        },
        delay_sec=delay_sec,
        reason=reason,
    )
    return await control_fan_and_pumps(batch_payload, db=db)


@router.post("/pump-12v", response_model=DeviceControlBatchOut, status_code=status.HTTP_201_CREATED)
async def control_surface_pump_12v(
    device_code: str = Body(default="esp32-node-01"),
    action: Optional[str] = Body(default="on", description="on/off hoặc START/STOP"),
    intensity: Optional[int] = Body(default=None, ge=0, le=100, description="Công suất bơm nổi 12V (0-100%)"),
    duration_sec: Optional[int] = Body(default=None, ge=1, le=120, description="Thời gian bơm tự ngắt (giây)"),
    delay_sec: Optional[float] = Body(default=None, ge=0.0, le=60.0),
    reason: Optional[str] = Body(default=None, max_length=255),
    db: Session = Depends(get_db),
) -> DeviceControlBatchOut:
    """API riêng cho Web & Mobile App điều khiển nhanh máy bơm nổi 12V (L298N ENA=10, IN1=11, IN2=12)."""
    batch_payload = DeviceControlBatchIn(
        device_code=device_code,
        pump_2={
            "action": action,
            "intensity": intensity,
            "duration_sec": duration_sec,
        },
        delay_sec=delay_sec,
        reason=reason,
    )
    return await control_fan_and_pumps(batch_payload, db=db)
