"""USB Serial (UART) bridge for direct ESP32 communication without WiFi/HTTP."""

from __future__ import annotations

import json
import logging
import threading
import time
from typing import Any, Optional

from sqlalchemy import select

from src.core.config import get_settings
from src.core.database import SessionLocal
from src.models.entities import CareLog, ControlCommand, Device, Plant, utcnow
from src.schemas.esp32 import ESP32TelemetryIn
from src.services.ai_monitoring_service import build_ai_monitoring_snapshot
from src.services.alert_service import build_alert_feed
from src.services.care_service import get_care_service
from src.services.ws_manager import ws_manager

logger = logging.getLogger(__name__)

try:
    import serial  # type: ignore
    from serial.tools import list_ports  # type: ignore
except ImportError:  # pragma: no cover
    serial = None
    list_ports = None

ESPRESSIF_VID = 0x303A


def _normalize_telemetry_dict(data: dict[str, Any]) -> dict[str, Any]:
    """Map compact UART keys (device/soil/temp/hum/lux/adc) to ESP32TelemetryIn keys."""
    normalized = dict(data)
    aliases = (
        ("device", "device_code"),
        ("soil", "soil_moisture"),
        ("temp", "temperature"),
        ("hum", "air_humidity"),
        ("lux", "light_intensity"),
        ("adc", "soil_raw_adc"),
    )
    for short_key, full_key in aliases:
        if full_key not in normalized and short_key in normalized:
            normalized[full_key] = normalized[short_key]
    return normalized


class SerialBridgeService:
    """Reads ESP32 telemetry/acks over USB Serial and sends actuator commands back."""

    def __init__(self) -> None:
        self._stop_event = threading.Event()
        self._thread: Optional[threading.Thread] = None
        self._serial: Optional[Any] = None
        self._write_lock = threading.Lock()
        self._active_port: Optional[str] = None
        self._device_ports: dict[str, str] = {}

    @property
    def active_port(self) -> Optional[str]:
        return self._active_port

    @property
    def status_label(self) -> str:
        settings = get_settings()
        if not settings.serial_enabled:
            return "disabled"
        if self._active_port:
            return f"connected:{self._active_port}"
        return "waiting_usb"

    @staticmethod
    def detect_port(configured_port: Optional[str] = None) -> Optional[str]:
        """Select configured COM port or auto-detect Espressif/USB-UART serial device."""
        if configured_port and configured_port.strip():
            return configured_port.strip()
        if list_ports is None:
            return None

        ports = list(list_ports.comports())
        if not ports:
            return None

        for port in ports:
            if getattr(port, "vid", None) == ESPRESSIF_VID:
                return port.device

        for port in ports:
            desc_upper = f"{port.description or ''} {port.hwid or ''}".upper()
            if any(token in desc_upper for token in ("USB", "CH34", "CP210", "FTDI", "SERIAL")):
                return port.device

        return ports[0].device

    def start(self) -> None:
        settings = get_settings()
        if not settings.serial_enabled:
            return
        if serial is None:  # pragma: no cover
            logger.warning("SERIAL_ENABLED=true but pyserial is not installed.")
            return
        if self._thread is not None and self._thread.is_alive():
            return

        self._stop_event.clear()
        self._thread = threading.Thread(target=self._run_loop, name="esp32-usb-serial", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop_event.set()
        self._close_serial()
        if self._thread is not None and self._thread.is_alive():
            self._thread.join(timeout=2.0)
        self._thread = None

    def _close_serial(self) -> None:
        with self._write_lock:
            if self._serial is not None:
                try:
                    self._serial.close()
                except Exception:  # pragma: no cover
                    pass
                self._serial = None
            self._active_port = None

    def _write_json_line(self, payload: dict[str, Any]) -> bool:
        line = json.dumps(payload, ensure_ascii=False) + "\n"
        with self._write_lock:
            if self._serial is None or not getattr(self._serial, "is_open", False):
                return False
            try:
                self._serial.write(line.encode("utf-8"))
                self._serial.flush()
                return True
            except Exception as exc:  # pragma: no cover
                logger.warning("Failed writing to USB Serial (%s): %s", self._active_port, exc)
                return False

    @staticmethod
    def _to_compact_command(cmd: dict[str, Any]) -> dict[str, Any]:
        action = str(cmd.get("action", "off")).lower()
        intensity = 0 if action == "off" else (cmd.get("intensity") if cmd.get("intensity") is not None else 100)
        pwm_duty = 0 if action == "off" else (
            cmd.get("pwm_duty") if cmd.get("pwm_duty") is not None else round(intensity * 255 / 100)
        )
        compact: dict[str, Any] = {
            "id": cmd["id"],
            "actuator": cmd["actuator"],
            "action": action,
            "intensity": intensity,
            "pwm_duty": pwm_duty,
            "duration_sec": cmd.get("duration_sec") or 0,
        }
        if cmd["actuator"] == "servo":
            compact["angle"] = (
                cmd["angle"] if cmd.get("angle") is not None else round(intensity * 180 / 100)
            )
        return compact

    def send_commands(self, device_code: str, commands: list[dict[str, Any]]) -> bool:
        """Send queued actuator commands down the active USB Serial connection as compact lines."""
        if not commands:
            return False
        known_port = self._device_ports.get(device_code)
        if known_port and self._active_port and known_port != self._active_port:
            return False

        all_sent = True
        for idx, cmd in enumerate(commands):
            compact = self._to_compact_command(cmd)
            ok = self._write_json_line({"type": "command", **compact})
            if not ok:
                all_sent = False
            if idx + 1 < len(commands):
                time.sleep(0.025)
        return all_sent

    def _run_loop(self) -> None:  # pragma: no cover
        settings = get_settings()
        while not self._stop_event.is_set():
            port = self.detect_port(settings.serial_port)
            if not port:
                self._stop_event.wait(2.5)
                continue

            try:
                ser = serial.Serial(port, baudrate=settings.serial_baudrate, timeout=1.0)
                with self._write_lock:
                    self._serial = ser
                    self._active_port = port
                logger.info("Connected to ESP32 over USB Serial: %s @ %d", port, settings.serial_baudrate)

                while not self._stop_event.is_set():
                    raw = ser.readline()
                    if not raw:
                        continue
                    text_line = raw.decode("utf-8", errors="ignore").strip()
                    if text_line:
                        try:
                            self.process_line(text_line, port_name=port)
                        except Exception as exc:
                            logger.exception("Error processing USB Serial line (%s): %s", port, exc)
            except Exception as exc:
                logger.warning("USB Serial connection closed (%s): %s", port, exc)
                self._close_serial()
                self._stop_event.wait(2.5)

        self._close_serial()

    def process_line(self, line: str, port_name: Optional[str] = None) -> None:
        """Parse and process one newline-delimited JSON message from ESP32 USB Serial."""
        stripped = line.strip()
        if not stripped.startswith("{"):
            return

        try:
            data = json.loads(stripped)
        except json.JSONDecodeError:
            return
        if not isinstance(data, dict):
            return

        msg_type = str(data.get("type", "")).lower()
        if msg_type in {"log", "pong"}:
            if msg_type == "log":
                logger.info("[ESP32 USB %s] %s", data.get("level", "info"), data.get("message", ""))
            return

        if msg_type == "ack":
            self._handle_ack(data)
            return

        if msg_type in {"", "telemetry"} and any(
            k in data for k in ("soil_moisture", "soil", "temperature", "temp")
        ):
            self._handle_telemetry(data, port_name=port_name)

    def _resolve_or_register_device(self, db, device_code: str) -> Device:
        device = db.scalar(select(Device).where(Device.device_code == device_code))
        if device is not None:
            return device

        settings = get_settings()
        default_plant = db.scalar(select(Plant).order_by(Plant.id).limit(1))
        device = Device(
            device_code=device_code,
            name=f"ESP32 USB Serial ({device_code})",
            plant_id=default_plant.id if default_plant else None,
            api_key=settings.esp32_default_api_key,
            has_camera=True,
            is_online=True,
        )
        db.add(device)
        db.flush()
        return device

    def _handle_telemetry(self, data: dict[str, Any], port_name: Optional[str]) -> None:
        normalized = _normalize_telemetry_dict(data)
        try:
            payload = ESP32TelemetryIn(**normalized)
        except Exception as exc:
            logger.warning("Invalid USB Serial telemetry payload: %s", exc)
            return

        if port_name:
            self._device_ports[payload.device_code] = port_name

        with SessionLocal() as db:
            device = self._resolve_or_register_device(db, payload.device_code)
            care_service = get_care_service()
            result = care_service.ingest_telemetry(db, device, payload)
            device_id = device.id
            env_snapshot = care_service.get_environment_snapshot(db, device)
            actuator_snapshot = care_service.get_actuator_status(db, device)
            alert_feed = build_alert_feed(db, device, limit=10)
            ai_snapshot = build_ai_monitoring_snapshot(db, device)

        ws_manager.publish_environment_threadsafe(
            payload.device_code, env_snapshot.model_dump(mode="json")
        )
        ws_manager.publish_actuator_status_threadsafe(
            payload.device_code, actuator_snapshot.model_dump(mode="json")
        )
        if alert_feed.active_alerts:
            alert_payload = alert_feed.model_dump(mode="json")
            ws_manager.publish_alerts_threadsafe(payload.device_code, alert_payload)
            ws_manager.broadcast_dashboard_threadsafe({"event": "alert", "data": alert_payload})
        ai_payload = ai_snapshot.model_dump(mode="json")
        ws_manager.publish_ai_monitoring_threadsafe(payload.device_code, ai_payload)
        ws_manager.broadcast_dashboard_threadsafe({"event": "ai_monitoring", "data": ai_payload})
        ws_manager.broadcast_dashboard_threadsafe(
            {
                "event": "telemetry",
                "data": {
                    "device_code": payload.device_code,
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

        if result.commands:
            cmd_dicts = [c.model_dump(mode="json") for c in result.commands]
            self.send_commands(payload.device_code, cmd_dicts)
            for cmd in result.commands:
                ws_manager.broadcast_dashboard_threadsafe(
                    {
                        "event": "action_history",
                        "data": {
                            "id": cmd.id,
                            "device_id": device_id,
                            "device_code": payload.device_code,
                            "plant_id": result.plant_id,
                            "actuator": cmd.actuator,
                            "action": cmd.action,
                            "intensity": cmd.intensity,
                            "pwm_duty": cmd.pwm_duty,
                            "duration_sec": cmd.duration_sec,
                            "source": cmd.source,
                            "status": cmd.status,
                            "reason": cmd.reason,
                            "created_at": cmd.created_at.isoformat(),
                        },
                    }
                )
        elif result.stage_code:
            self._write_json_line({"type": "telemetry_ack", "stage_code": result.stage_code})

    def _handle_ack(self, data: dict[str, Any]) -> None:
        command_id = data.get("command_id")
        device_code = data.get("device_code")
        ack_status = data.get("status", "acked")
        ack_message = data.get("message")
        if not command_id or not device_code or ack_status not in {"acked", "failed"}:
            return

        with SessionLocal() as db:
            device = db.scalar(select(Device).where(Device.device_code == device_code))
            if device is None:
                return
            cmd = db.get(ControlCommand, int(command_id))
            if cmd is None or cmd.device_id != device.id:
                return

            cmd.status = ack_status
            cmd.ack_message = ack_message
            cmd.acked_at = utcnow()
            care_service = get_care_service()
            if ack_status == "failed":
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
                            message=ack_message or f"Thiết bị báo lỗi khi thực thi {cmd.actuator} {cmd.action}.",
                        )
                    )
            db.commit()
            db.refresh(cmd)
            status_out = care_service.get_actuator_status(db, device)
            alert_feed = build_alert_feed(db, device, limit=10) if ack_status == "failed" else None

        pwm_duty = round(cmd.intensity * 255 / 100) if cmd.intensity is not None else None
        ws_manager.broadcast_dashboard_threadsafe(
            {
                "event": "action_history",
                "data": {
                    "id": cmd.id,
                    "device_id": cmd.device_id,
                    "device_code": device_code,
                    "plant_id": cmd.plant_id,
                    "actuator": cmd.actuator,
                    "action": cmd.action,
                    "intensity": cmd.intensity,
                    "pwm_duty": pwm_duty,
                    "duration_sec": cmd.duration_sec,
                    "source": cmd.source,
                    "status": cmd.status,
                    "reason": cmd.reason,
                    "ack_message": cmd.ack_message,
                    "created_at": cmd.created_at.isoformat(),
                    "acked_at": cmd.acked_at.isoformat() if cmd.acked_at else None,
                },
            }
        )
        status_payload = status_out.model_dump(mode="json")
        ws_manager.publish_actuator_status_threadsafe(device_code, status_payload)
        ws_manager.broadcast_dashboard_threadsafe(
            {
                "event": "actuator_status",
                "data": status_payload,
            }
        )
        if alert_feed is not None:
            alert_payload = alert_feed.model_dump(mode="json")
            ws_manager.publish_alerts_threadsafe(device_code, alert_payload)
            ws_manager.broadcast_dashboard_threadsafe({"event": "alert", "data": alert_payload})


serial_bridge = SerialBridgeService()