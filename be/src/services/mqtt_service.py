"""Optional MQTT network bridge for ESP32 devices alongside HTTP & WebSocket."""

from __future__ import annotations

import json
import logging
from typing import Optional

from sqlalchemy import select

from src.core.config import get_settings
from src.core.database import SessionLocal
from src.models.entities import Device
from src.schemas.esp32 import ESP32TelemetryIn
from src.services.ai_monitoring_service import build_ai_monitoring_snapshot
from src.services.alert_service import build_alert_feed
from src.services.care_service import get_care_service
from src.services.ws_manager import ws_manager

logger = logging.getLogger(__name__)

try:
    import paho.mqtt.client as mqtt  # type: ignore
except ImportError:  # pragma: no cover
    mqtt = None


class MQTTBridgeService:
    """Subscribes to ESP32 MQTT telemetry topics and publishes AI actuator commands."""

    def __init__(self) -> None:
        self._client: Optional[object] = None

    def start(self) -> None:
        settings = get_settings()
        if not settings.mqtt_enabled:
            return
        if mqtt is None:
            logger.warning("MQTT_ENABLED=true but paho-mqtt is not installed.")
            return

        client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
        if settings.mqtt_username:
            client.username_pw_set(settings.mqtt_username, settings.mqtt_password)

        prefix = settings.mqtt_topic_prefix.strip("/")
        telemetry_topic = f"{prefix}/+/telemetry"

        def on_connect(c, userdata, flags, reason_code, properties=None):
            logger.info("Connected to MQTT broker %s:%s", settings.mqtt_broker_host, settings.mqtt_broker_port)
            c.subscribe(telemetry_topic)

        def on_message(c, userdata, msg):
            try:
                parts = msg.topic.split("/")
                device_code = parts[1] if len(parts) >= 3 else None
                data = json.loads(msg.payload.decode("utf-8"))
                if device_code and "device_code" not in data:
                    data["device_code"] = device_code
                payload = ESP32TelemetryIn(**data)

                with SessionLocal() as db:
                    device = db.scalar(select(Device).where(Device.device_code == payload.device_code))
                    if device is None:
                        logger.warning("MQTT telemetry from unregistered device: %s", payload.device_code)
                        return
                    if settings.require_device_api_key and data.get("api_key") != device.api_key:
                        logger.warning("Invalid MQTT api_key for device: %s", payload.device_code)
                        return
                    care_service = get_care_service()
                    result = care_service.ingest_telemetry(db, device, payload)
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
                    cmd_topic = f"{prefix}/{payload.device_code}/commands"
                    c.publish(
                        cmd_topic,
                        json.dumps([cmd.model_dump(mode="json") for cmd in result.commands]),
                    )
            except Exception as exc:  # pragma: no cover
                logger.exception("Error processing MQTT message on %s: %s", msg.topic, exc)

        client.on_connect = on_connect
        client.on_message = on_message
        client.connect_async(settings.mqtt_broker_host, settings.mqtt_broker_port, keepalive=60)
        client.loop_start()
        self._client = client

    def stop(self) -> None:
        if self._client is not None:
            self._client.loop_stop()  # type: ignore[attr-defined]
            self._client.disconnect()  # type: ignore[attr-defined]
            self._client = None


mqtt_bridge = MQTTBridgeService()
