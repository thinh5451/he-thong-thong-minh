"""Async delayed-execution & per-actuator debounce scheduler for fan/pump commands."""

from __future__ import annotations

import asyncio
import logging
from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.core.database import SessionLocal
from src.models.entities import ControlCommand, Device
from src.schemas.esp32 import ActuatorCommandOut
from src.schemas.sensor import ActionHistoryOut, DeviceActuatorStatusOut
from src.services.care_service import get_care_service
from src.services.serial_service import serial_bridge
from src.services.ws_manager import ws_manager

logger = logging.getLogger(__name__)


def command_to_history_out(cmd: ControlCommand, device_code: Optional[str]) -> ActionHistoryOut:
    pwm_duty = round(cmd.intensity * 255 / 100) if cmd.intensity is not None else None
    angle = (
        round(cmd.intensity * 180 / 100)
        if (cmd.actuator == "servo" and cmd.intensity is not None)
        else None
    )
    return ActionHistoryOut(
        id=cmd.id,
        device_id=cmd.device_id,
        device_code=device_code,
        plant_id=cmd.plant_id,
        actuator=cmd.actuator,
        action=cmd.action,
        intensity=cmd.intensity,
        pwm_duty=pwm_duty,
        angle=angle,
        duration_sec=cmd.duration_sec,
        source=cmd.source,
        status=cmd.status,
        reason=cmd.reason,
        ack_message=cmd.ack_message,
        created_at=cmd.created_at,
        acked_at=cmd.acked_at,
    )


async def dispatch_and_broadcast_commands(
    db: Session,
    device: Device,
    commands: list[ControlCommand],
) -> tuple[list[ActionHistoryOut], DeviceActuatorStatusOut]:
    """Push commands to ESP32 (WS or USB Serial) and broadcast history & actuator status."""
    cmd_outs = [ActuatorCommandOut.model_validate(cmd).model_dump(mode="json") for cmd in commands]
    pushed = await ws_manager.send_to_device(
        device.device_code,
        {"event": "commands", "commands": cmd_outs},
    )
    if not pushed:
        pushed = serial_bridge.send_commands(device.device_code, cmd_outs)
    if pushed:
        for cmd in commands:
            cmd.status = "sent"
        db.commit()
        for cmd in commands:
            db.refresh(cmd)

    history_items = [command_to_history_out(cmd, device.device_code) for cmd in commands]
    for item in history_items:
        await ws_manager.broadcast_dashboard(
            {
                "event": "action_history",
                "data": item.model_dump(mode="json"),
            }
        )

    status_out = get_care_service().get_actuator_status(db, device)
    status_payload = status_out.model_dump(mode="json")
    await ws_manager.publish_actuator_status(device.device_code, status_payload)
    await ws_manager.broadcast_dashboard(
        {
            "event": "actuator_status",
            "data": status_payload,
        }
    )
    return history_items, status_out


class ActionDelayScheduler:
    """Manages delayed execution (e.g. 3s debounce) for manual fan and pump commands."""

    def __init__(self) -> None:
        self._tasks: dict[tuple[str, str], tuple[int, asyncio.Task[None]]] = {}

    def cancel_pending_for(self, device_code: str, actuator: str) -> bool:
        key = (device_code, actuator)
        entry = self._tasks.pop(key, None)
        if entry is not None:
            _, task = entry
            if not task.done():
                task.cancel()
                return True
        return False

    def cancel_device_all(self, device_code: str) -> int:
        cancelled = 0
        for key in [k for k in self._tasks if k[0] == device_code]:
            entry = self._tasks.pop(key, None)
            if entry is not None:
                _, task = entry
                if not task.done():
                    task.cancel()
                    cancelled += 1
        return cancelled

    def cancel_all(self) -> None:
        for key in list(self._tasks.keys()):
            entry = self._tasks.pop(key, None)
            if entry is not None:
                _, task = entry
                if not task.done():
                    task.cancel()

    def delayed_command_ids(self, device_code: str) -> set[int]:
        """Return command IDs currently waiting on a scheduled delay for `device_code`."""
        return {
            cmd_id
            for (dev_code, _), (cmd_id, task) in self._tasks.items()
            if dev_code == device_code and not task.done()
        }

    async def schedule_commands(
        self,
        device_code: str,
        commands: list[ControlCommand],
        delay_sec: float,
    ) -> list[ActionHistoryOut]:
        """Broadcast queued commands and schedule each actuator command after `delay_sec`."""
        for cmd in commands:
            self.cancel_pending_for(device_code, cmd.actuator)
            task = asyncio.create_task(
                self._execute_after_delay(
                    device_code=device_code,
                    command_id=cmd.id,
                    actuator=cmd.actuator,
                    delay_sec=delay_sec,
                )
            )
            self._tasks[(device_code, cmd.actuator)] = (cmd.id, task)

        history_items = [command_to_history_out(cmd, device_code) for cmd in commands]
        for item in history_items:
            await ws_manager.broadcast_dashboard(
                {
                    "event": "action_history",
                    "data": item.model_dump(mode="json"),
                }
            )

        return history_items

    async def _execute_after_delay(
        self,
        device_code: str,
        command_id: int,
        actuator: str,
        delay_sec: float,
    ) -> None:
        key = (device_code, actuator)
        try:
            await asyncio.sleep(delay_sec)
            with SessionLocal() as db:
                device = db.scalar(select(Device).where(Device.device_code == device_code))
                cmd = db.get(ControlCommand, command_id)
                if device is None or cmd is None or cmd.status != "pending":
                    return

                get_care_service().sync_actuator_state(
                    db=db,
                    device=device,
                    actuator=cmd.actuator,
                    is_on=(cmd.action == "on"),
                    intensity=cmd.intensity,
                    duration_sec=cmd.duration_sec,
                    source=cmd.source,
                    command_id=cmd.id,
                )
                db.commit()
                db.refresh(cmd)
                await dispatch_and_broadcast_commands(db, device, [cmd])
        except asyncio.CancelledError:
            logger.debug("Cancelled delayed command %s for %s/%s", command_id, device_code, actuator)
        except Exception as exc:  # pragma: no cover
            logger.exception("Failed executing delayed command %s: %s", command_id, exc)
        finally:
            current = self._tasks.get(key)
            if current is not None and current[0] == command_id:
                self._tasks.pop(key, None)


action_delay_scheduler = ActionDelayScheduler()
