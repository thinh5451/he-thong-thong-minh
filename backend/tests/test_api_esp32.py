"""Integration tests for streamlined Sensors, Actions History, External USB Camera, and WebSocket APIs."""

import asyncio
import json

import httpx
import numpy as np

from src.services.usb_camera_service import get_usb_camera_service


class _FakeVideoCapture:
    """Mock OpenCV VideoCapture returning a green-leaf plant frame."""

    def __init__(self, index: int) -> None:
        self.index = index
        self._opened = index == 1

    def isOpened(self) -> bool:
        return self._opened

    def read(self):
        if not self._opened:
            return False, None
        # BGR image (OpenCV order): soil brown background + green leaf circle
        frame = np.full((240, 320, 3), (20, 30, 40), dtype=np.uint8)
        yy, xx = np.ogrid[:240, :320]
        mask = (xx - 160) ** 2 + (yy - 120) ** 2 <= 65**2
        frame[mask] = (55, 175, 35)  # BGR green
        return True, frame

    def getBackendName(self) -> str:
        return "MOCK_USB_DSHOW"

    def release(self) -> None:
        self._opened = False


def test_health_and_initial_sensor_latest(client):
    resp = client.get("/api/v1/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"

    latest = client.get("/api/v1/sensors/latest?device_code=esp32-node-01")
    assert latest.status_code == 200
    assert latest.json()["stage_code"] == "vegetative"


def test_sensor_telemetry_creates_ai_action_history_and_displays_latest(client):
    unauth = client.post(
        "/api/v1/sensors/telemetry",
        json={
            "device_code": "esp32-node-01",
            "soil_moisture": 35.0,
            "temperature": 33.5,
            "air_humidity": 52.0,
            "light_intensity": 200.0,
        },
    )
    assert unauth.status_code == 401

    resp = client.post(
        "/api/v1/sensors/telemetry",
        headers={"X-Device-Key": "test-esp32-key"},
        json={
            "device_code": "esp32-node-01",
            "soil_moisture": 35.0,
            "temperature": 33.5,
            "air_humidity": 52.0,
            "light_intensity": 200.0,
            "ip_address": "192.168.1.55",
            "firmware_version": "esp32s3-1.0.0",
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["stage_code"] == "vegetative"
    actuators = {c["actuator"]: c for c in body["commands"]}
    assert "pump" in actuators and actuators["pump"]["action"] == "on"
    assert "fan" in actuators and actuators["fan"]["action"] == "on"

    # Latest & readings APIs reflect the telemetry
    latest = client.get("/api/v1/sensors/latest?device_code=esp32-node-01").json()
    assert latest["reading"]["soil_moisture"] == 35.0
    readings = client.get("/api/v1/sensors/readings?device_code=esp32-node-01").json()
    assert len(readings) >= 1

    # Ack pump command and verify action history contains both AI & manual actions
    pump_id = actuators["pump"]["id"]
    ack = client.post(
        f"/api/v1/actions/{pump_id}/ack",
        headers={"X-Device-Code": "esp32-node-01", "X-Device-Key": "test-esp32-key"},
        json={"status": "acked", "message": "Pump ran successfully"},
    )
    assert ack.status_code == 200
    assert ack.json()["status"] == "acked"

    manual = client.post(
        "/api/v1/actions/trigger",
        json={
            "device_code": "esp32-node-01",
            "actuator": "pump",
            "action": "on",
            "duration_sec": 5,
            "reason": "Tưới bổ sung từ giao diện Web",
        },
    )
    assert manual.status_code == 201
    assert manual.json()["source"] == "manual"

    history = client.get("/api/v1/actions/history?device_code=esp32-node-01").json()
    assert len(history) >= 2
    assert any(h["source"] == "manual" and h["reason"] == "Tưới bổ sung từ giao diện Web" for h in history)
    assert any(h["source"] == "ai_auto" and h["actuator"] == "pump" and h["status"] == "acked" for h in history)


def test_external_usb_camera_blocks_default_cam_and_captures_usb(client, monkeypatch):
    from src.services.care_service import get_care_service

    usb_service = get_usb_camera_service()
    monkeypatch.setattr(usb_service, "_open_capture", lambda idx: _FakeVideoCapture(idx))
    # Keep synthetic green-circle fixture deterministic on the HSV pipeline
    vision_analyzer = get_care_service().vision_analyzer
    monkeypatch.setattr(vision_analyzer, "_stage_yolo_model", None)
    monkeypatch.setattr(vision_analyzer, "_health_yolo_model", None)

    # Built-in default laptop camera (index 0) must ALWAYS be rejected
    blocked_capture = client.post("/api/v1/camera/usb/capture?camera_index=0")
    assert blocked_capture.status_code == 400
    assert "index 0" in blocked_capture.json()["detail"]

    blocked_stream = client.get("/api/v1/camera/usb/stream?camera_index=0")
    assert blocked_stream.status_code == 400

    # List only external USB cameras (index >= 1)
    devices = client.get("/api/v1/camera/usb/devices?max_scan=3").json()
    assert len(devices) == 1
    assert devices[0]["camera_index"] == 1

    # Capture from external USB camera index 1 -> Vision AI + DB save
    cap_resp = client.post("/api/v1/camera/usb/capture?device_code=esp32-node-01&camera_index=1")
    assert cap_resp.status_code == 200
    cap_data = cap_resp.json()
    assert cap_data["camera_source"] == "usb_external"
    assert cap_data["camera_index"] == 1
    assert cap_data["health_status"] == "healthy"
    assert cap_data["image_url"].startswith("/captures/")

    captures = client.get("/api/v1/camera/captures?device_code=esp32-node-01").json()
    assert len(captures) >= 1


def test_websocket_dashboard_receives_action_history_live(client):
    with client.websocket_connect("/ws/dashboard") as dash_ws:
        resp = client.post(
            "/api/v1/actions/trigger",
            json={
                "device_code": "esp32-node-01",
                "actuator": "fan",
                "action": "on",
                "reason": "Bật quạt làm mát từ Web",
            },
        )
        assert resp.status_code == 201
        msg = dash_ws.receive_json()
        assert msg["event"] == "action_history"
        assert msg["data"]["actuator"] == "fan"
        assert msg["data"]["action"] == "on"


def test_esp32_websocket_telemetry(client):
    with client.websocket_connect("/ws/dashboard") as dash_ws:
        with client.websocket_connect("/ws/esp32/esp32-node-01?api_key=test-esp32-key") as ws:
            ws.send_json({"type": "ping"})
            assert ws.receive_json() == {"type": "pong"}

            ws.send_json(
                {
                    "type": "telemetry",
                    "soil_moisture": 65.0,
                    "temperature": 25.0,
                    "air_humidity": 70.0,
                    "light_intensity": 600.0,
                }
            )
            reply = ws.receive_json()
            assert reply["type"] == "telemetry_ack"
            assert reply["data"]["stage_code"] == "vegetative"

            dash_msg = dash_ws.receive_json()
            assert dash_msg["event"] == "telemetry"
            assert dash_msg["data"]["temperature"] == 25.0
            assert dash_msg["data"]["air_humidity"] == 70.0
            assert dash_msg["data"]["light_intensity"] == 600.0
            assert dash_msg["data"]["soil_moisture"] == 65.0


def test_environment_realtime_json_snapshot(client):
    not_found = client.get("/api/v1/sensors/realtime?device_code=unknown-node")
    assert not_found.status_code == 404

    post_resp = client.post(
        "/api/v1/sensors/telemetry",
        headers={"X-Device-Key": "test-esp32-key"},
        json={
            "device_code": "esp32-node-01",
            "soil_moisture": 61.0,
            "temperature": 28.6,
            "air_humidity": 64.5,
            "light_intensity": 520.0,
            "soil_raw_adc": 1820,
        },
    )
    assert post_resp.status_code == 200

    rt = client.get("/api/v1/sensors/realtime?device_code=esp32-node-01")
    assert rt.status_code == 200
    body = rt.json()
    assert body["device_code"] == "esp32-node-01"
    assert body["is_online"] is True
    assert body["has_data"] is True
    assert body["is_realtime"] is True
    assert body["temperature"] == 28.6
    assert body["air_humidity"] == 64.5
    assert body["light_intensity"] == 520.0
    assert body["soil_moisture"] == 61.0
    assert body["soil_raw_adc"] == 1820
    assert body["units"] == {
        "temperature": "°C",
        "air_humidity": "%",
        "light_intensity": "lux",
        "soil_moisture": "%",
    }
    assert body["stage_code"] == "vegetative"
    assert body["optimal_ranges"]["temperature"]["unit"] == "°C"
    assert body["optimal_ranges"]["soil_moisture"]["min"] <= body["optimal_ranges"]["soil_moisture"]["max"]
    assert body["age_seconds"] is not None and body["age_seconds"] >= 0


def test_environment_realtime_sse_stream_receives_live_updates(client):
    from src.services.ws_manager import ws_manager

    async def _run_sse_flow():
        transport = httpx.ASGITransport(app=client.app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as ac:
            async def _push_telemetry_once_subscribed():
                for _ in range(50):
                    if ws_manager._env_subscribers.get("esp32-node-01"):
                        break
                    await asyncio.sleep(0.02)
                post_resp = await ac.post(
                    "/api/v1/sensors/telemetry",
                    headers={"X-Device-Key": "test-esp32-key"},
                    json={
                        "device_code": "esp32-node-01",
                        "soil_moisture": 49.5,
                        "temperature": 30.2,
                        "air_humidity": 58.0,
                        "light_intensity": 740.0,
                    },
                )
                assert post_resp.status_code == 200

            pusher = asyncio.create_task(_push_telemetry_once_subscribed())
            events: list[tuple[str, dict]] = []
            async with ac.stream(
                "GET",
                "/api/v1/sensors/realtime?device_code=esp32-node-01&max_events=2&heartbeat_sec=2.0",
                headers={"Accept": "text/event-stream"},
            ) as stream_resp:
                assert stream_resp.status_code == 200
                assert "text/event-stream" in stream_resp.headers["content-type"]

                current_event = None
                async for line in stream_resp.aiter_lines():
                    if line.startswith("event:"):
                        current_event = line.split(":", 1)[1].strip()
                    elif line.startswith("data:"):
                        payload = json.loads(line.split(":", 1)[1].strip())
                        events.append((current_event or "message", payload))
            await pusher
            return events

    events = asyncio.run(_run_sse_flow())
    assert len(events) == 2
    assert events[0][0] == "environment"
    assert events[1][0] == "environment"
    live_data = events[1][1]
    assert live_data["temperature"] == 30.2
    assert live_data["air_humidity"] == 58.0
    assert live_data["light_intensity"] == 740.0
    assert live_data["soil_moisture"] == 49.5
    assert live_data["is_realtime"] is True


def test_control_fan_and_two_pumps_and_query_status(client):
    # Validation: empty batch or intensity=0 on action='on' must fail with 422
    empty_resp = client.post("/api/v1/actions/control", json={"device_code": "esp32-node-01"})
    assert empty_resp.status_code == 422

    zero_on = client.post(
        "/api/v1/actions/control",
        json={"device_code": "esp32-node-01", "fan": {"action": "on", "intensity": 0}},
    )
    assert zero_on.status_code == 422

    # Turn on fan + pump_1 + pump_2 with custom intensities
    ctrl_resp = client.post(
        "/api/v1/actions/control",
        json={
            "device_code": "esp32-node-01",
            "fan": {"action": "on", "intensity": 75},
            "pump_1": {"action": "on", "intensity": 90, "duration_sec": 12},
            "pump_2": {"action": "on", "intensity": 60, "duration_sec": 8},
            "reason": "Bật quạt và 2 máy bơm từ Web",
        },
    )
    assert ctrl_resp.status_code == 201
    ctrl_body = ctrl_resp.json()
    assert len(ctrl_body["commands"]) == 3
    cmds_by_name = {c["actuator"]: c for c in ctrl_body["commands"]}
    assert cmds_by_name["fan"]["intensity"] == 75
    assert cmds_by_name["fan"]["pwm_duty"] == 191
    assert cmds_by_name["pump_1"]["intensity"] == 90
    assert cmds_by_name["pump_1"]["duration_sec"] == 12
    assert cmds_by_name["pump_2"]["intensity"] == 60

    # Verify GET /api/v1/actions/status reports ON/OFF and intensities accurately
    status_resp = client.get("/api/v1/actions/status?device_code=esp32-node-01")
    assert status_resp.status_code == 200
    st = status_resp.json()
    assert st["fan"]["is_on"] is True
    assert st["fan"]["state"] == "on"
    assert st["fan"]["intensity"] == 75
    assert st["fan"]["pwm_duty"] == 191

    assert st["pump_1"]["is_on"] is True
    assert st["pump_1"]["intensity"] == 90
    assert st["pump_1"]["remaining_sec"] is not None

    assert st["pump_2"]["is_on"] is True
    assert st["pump_2"]["intensity"] == 60

    # Turn off pump_2 and lower fan intensity via /control
    update_resp = client.post(
        "/api/v1/actions/control",
        json={
            "device_code": "esp32-node-01",
            "fan": {"action": "on", "intensity": 40},
            "pump_2": {"action": "off"},
        },
    )
    assert update_resp.status_code == 201
    st2 = update_resp.json()["status"]
    assert st2["fan"]["is_on"] is True
    assert st2["fan"]["intensity"] == 40
    assert st2["pump_1"]["is_on"] is True  # unchanged
    assert st2["pump_1"]["intensity"] == 90
    assert st2["pump_2"]["is_on"] is False
    assert st2["pump_2"]["state"] == "off"
    assert st2["pump_2"]["intensity"] == 0
    assert st2["pump_2"]["pwm_duty"] == 0

    # Failed ack from ESP32 resets the ON actuator state back to OFF / 0%
    fan_cmd_id = update_resp.json()["commands"][0]["id"]
    fail_ack = client.post(
        f"/api/v1/actions/{fan_cmd_id}/ack",
        headers={"X-Device-Code": "esp32-node-01", "X-Device-Key": "test-esp32-key"},
        json={"status": "failed", "message": "Fan driver fault"},
    )
    assert fail_ack.status_code == 200
    st3 = client.get("/api/v1/actions/status?device_code=esp32-node-01").json()
    assert st3["fan"]["is_on"] is False
    assert st3["fan"]["intensity"] == 0

    # Ack pump_1 & pump_2 execution, then simulate ESP32 telemetry reporting updated hardware states
    pump1_cmd_id = cmds_by_name["pump_1"]["id"]
    pump2_cmd_id = update_resp.json()["commands"][1]["id"]
    for cid, msg in ((pump1_cmd_id, "Pump1 ON (90%)"), (pump2_cmd_id, "Pump2 OFF")):
        ack_resp = client.post(
            f"/api/v1/actions/{cid}/ack",
            headers={"X-Device-Code": "esp32-node-01", "X-Device-Key": "test-esp32-key"},
            json={"status": "acked", "message": msg},
        )
        assert ack_resp.status_code == 200

    # Telemetry hardware state report updates actuator status too
    tel_resp = client.post(
        "/api/v1/sensors/telemetry",
        headers={"X-Device-Key": "test-esp32-key"},
        json={
            "device_code": "esp32-node-01",
            "soil_moisture": 60.0,
            "temperature": 33.5,
            "air_humidity": 68.0,
            "light_intensity": 500.0,
            "fan_on": True,
            "fan_intensity": 55,
            "pump_1_on": False,
            "pump_2_on": True,
            "pump_2_intensity": 80,
        },
    )
    assert tel_resp.status_code == 200
    st4 = client.get("/api/v1/actions/status?device_code=esp32-node-01").json()
    assert st4["fan"]["is_on"] is True and st4["fan"]["intensity"] == 55
    assert st4["pump_1"]["is_on"] is False and st4["pump_1"]["intensity"] == 0
    assert st4["pump_2"]["is_on"] is True and st4["pump_2"]["intensity"] == 80


def test_actuator_status_sse_stream_receives_live_control(client):
    from src.services.ws_manager import ws_manager

    async def _run_status_sse():
        transport = httpx.ASGITransport(app=client.app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as ac:
            async def _trigger_control_once_subscribed():
                for _ in range(50):
                    if ws_manager._actuator_subscribers.get("esp32-node-01"):
                        break
                    await asyncio.sleep(0.02)
                ctrl = await ac.post(
                    "/api/v1/actions/control",
                    json={
                        "device_code": "esp32-node-01",
                        "fan": {"action": "on", "intensity": 85},
                        "pump_1": {"action": "on", "intensity": 70, "duration_sec": 6},
                    },
                )
                assert ctrl.status_code == 201

            pusher = asyncio.create_task(_trigger_control_once_subscribed())
            events: list[tuple[str, dict]] = []
            async with ac.stream(
                "GET",
                "/api/v1/actions/status?device_code=esp32-node-01&max_events=2&heartbeat_sec=2.0",
                headers={"Accept": "text/event-stream"},
            ) as stream_resp:
                assert stream_resp.status_code == 200
                current_event = None
                async for line in stream_resp.aiter_lines():
                    if line.startswith("event:"):
                        current_event = line.split(":", 1)[1].strip()
                    elif line.startswith("data:"):
                        events.append((current_event or "message", json.loads(line.split(":", 1)[1].strip())))
            await pusher
            return events

    events = asyncio.run(_run_status_sse())
    assert len(events) == 2
    assert events[0][0] == "actuator_status"
    assert events[1][0] == "actuator_status"
    live_status = events[1][1]
    assert live_status["fan"]["is_on"] is True
    assert live_status["fan"]["intensity"] == 85
    assert live_status["pump_1"]["is_on"] is True
    assert live_status["pump_1"]["intensity"] == 70


def test_cors_allows_any_frontend_origin_and_private_network(client):
    preflight = client.options(
        "/api/v1/sensors/realtime",
        headers={
            "Origin": "https://external-fe.example.com",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Private-Network": "true",
        },
    )
    assert preflight.status_code == 200
    assert preflight.headers.get("access-control-allow-origin") == "https://external-fe.example.com"
    assert preflight.headers.get("access-control-allow-credentials") == "true"
    assert preflight.headers.get("access-control-allow-private-network") == "true"

    lan_get = client.get(
        "/api/v1/health",
        headers={"Origin": "http://192.168.69.99:5173"},
    )
    assert lan_get.status_code == 200
    assert lan_get.headers.get("access-control-allow-origin") == "http://192.168.69.99:5173"
    assert lan_get.headers.get("access-control-allow-credentials") == "true"


def test_usb_serial_bridge_receives_telemetry_and_dispatches_commands(client, monkeypatch):
    from src.services.serial_service import serial_bridge

    written_lines: list[str] = []

    class _FakeSerial:
        is_open = True

        def write(self, data: bytes) -> int:
            written_lines.append(data.decode("utf-8"))
            return len(data)

        def flush(self) -> None:
            pass

    monkeypatch.setattr(serial_bridge, "_serial", _FakeSerial())
    monkeypatch.setattr(serial_bridge, "_active_port", "COM7")

    # 1. ESP32 sends telemetry JSON line over USB Serial (no HTTP API call needed)
    serial_bridge.process_line(
        json.dumps(
            {
                "type": "telemetry",
                "device_code": "esp32-node-01",
                "soil_moisture": 58.2,
                "soil_raw_adc": 1910,
                "temperature": 27.9,
                "air_humidity": 66.4,
                "light_intensity": 540.0,
                "fan_on": False,
                "fan_intensity": 0,
                "pump_1_on": False,
                "pump_1_intensity": 0,
                "pump_2_on": False,
                "pump_2_intensity": 0,
            }
        ),
        port_name="COM7",
    )

    rt = client.get("/api/v1/sensors/realtime?device_code=esp32-node-01").json()
    assert rt["temperature"] == 27.9
    assert rt["air_humidity"] == 66.4
    assert rt["light_intensity"] == 540.0
    assert rt["soil_moisture"] == 58.2
    assert any(
        '"type": "telemetry_ack"' in line or '"type": "command"' in line
        for line in written_lines
    )

    # 2. Web triggers fan + pump_1 -> Backend pushes commands down USB Serial & marks 'sent'
    written_lines.clear()
    ctrl = client.post(
        "/api/v1/actions/control",
        json={
            "device_code": "esp32-node-01",
            "fan": {"action": "on", "intensity": 80},
            "pump_1": {"action": "on", "intensity": 95, "duration_sec": 7},
        },
    )
    assert ctrl.status_code == 201
    cmd_ids = {c["actuator"]: c["id"] for c in ctrl.json()["commands"]}
    assert all(c["status"] == "sent" for c in ctrl.json()["commands"])
    assert len(written_lines) == 2
    sent_cmds = [json.loads(line) for line in written_lines]
    assert all(item["type"] == "command" for item in sent_cmds)
    assert all(len(line.encode("utf-8")) < 160 for line in written_lines)
    assert {item["actuator"] for item in sent_cmds} == {"fan", "pump_1"}

    # 3. ESP32 sends ack over USB Serial -> Backend marks command 'acked'
    serial_bridge.process_line(
        json.dumps(
            {
                "type": "ack",
                "command_id": cmd_ids["fan"],
                "device_code": "esp32-node-01",
                "status": "acked",
                "message": "Fan ON (80%)",
            }
        ),
        port_name="COM7",
    )
    st = client.get("/api/v1/actions/status?device_code=esp32-node-01").json()
    assert st["fan"]["is_on"] is True
    assert st["fan"]["intensity"] == 80
    assert st["fan"]["command_status"] == "acked"
    assert st["by_id"]["fan-01"]["is_on"] is True
    assert st["by_id"]["pump-01"]["device_id"] == "pump-01"
    assert st["by_id"]["spray-01"]["device_id"] == "spray-01"


def test_hmi_aliases_stop_pwm_and_manual_override_protection(client):
    # Turn ON pump-01 and spray-01 via HMI device IDs, and turn OFF fan-01 via STOP + pwm=0
    resp = client.post(
        "/api/v1/actions/control",
        json={
            "device_code": "esp32-node-01",
            "fan-01": {"status": "STOP", "pwm": 0},
            "pump-01": {"action": "ON", "intensity": 85, "duration_sec": 10},
            "spray-01": {"action": "START", "pwm": 153, "duration_sec": 6},
        },
    )
    assert resp.status_code == 201
    st = resp.json()["status"]
    assert st["by_id"]["fan-01"]["is_on"] is False
    assert st["by_id"]["fan-01"]["pwm_duty"] == 0
    assert st["by_id"]["pump-01"]["is_on"] is True
    assert st["by_id"]["pump-01"]["intensity"] == 85
    assert st["by_id"]["spray-01"]["is_on"] is True
    assert st["by_id"]["spray-01"]["intensity"] == 60

    # Single-item shorthand payload: turn ON fan-01 manually
    shorthand = client.post(
        "/api/v1/actions/control",
        json={
            "device_code": "esp32-node-01",
            "device_id": "fan-01",
            "action": "ON",
            "intensity": 70,
        },
    )
    assert shorthand.status_code == 201
    assert shorthand.json()["status"]["fan"]["is_on"] is True
    assert shorthand.json()["status"]["fan"]["intensity"] == 70

    # Even when normal-temperature telemetry arrives (24.5C) while care_mode='auto_ai',
    # AI MUST NOT override the manual fan-01 ON state during manual_override_seconds!
    tel = client.post(
        "/api/v1/sensors/telemetry",
        headers={"X-Device-Key": "test-esp32-key"},
        json={
            "device_code": "esp32-node-01",
            "soil_moisture": 65.0,
            "temperature": 24.5,
            "air_humidity": 65.0,
            "light_intensity": 550.0,
            "fan_on": True,
            "fan_intensity": 70,
        },
    )
    assert tel.status_code == 200
    ai_fan_cmds = [
        c for c in tel.json()["commands"] if c["actuator"] == "fan" and c["source"] == "ai_auto"
    ]
    assert ai_fan_cmds == []
    st_after = client.get("/api/v1/actions/status?device_code=esp32-node-01").json()
    assert st_after["by_id"]["fan-01"]["is_on"] is True
    assert st_after["by_id"]["fan-01"]["intensity"] == 70


def test_control_delay_default_3s_and_debounce(client, monkeypatch):
    from src.core.config import get_settings
    from src.services.action_delay_service import action_delay_scheduler
    from src.services.serial_service import serial_bridge

    written_lines: list[str] = []

    class _FakeSerial:
        is_open = True

        def write(self, data: bytes) -> int:
            written_lines.append(data.decode("utf-8"))
            return len(data)

        def flush(self) -> None:
            pass

    monkeypatch.setattr(serial_bridge, "_serial", _FakeSerial())
    monkeypatch.setattr(serial_bridge, "_active_port", "COM7")

    # 1. Verify default control_delay_seconds=3.0 is applied when delay_sec is omitted
    settings = get_settings()
    monkeypatch.setattr(settings, "control_delay_seconds", 3.0)
    try:
        async def _check_default_delay_and_debounce():
            transport = httpx.ASGITransport(app=client.app)
            async with httpx.AsyncClient(transport=transport, base_url="http://test") as ac:
                default_resp = await ac.post(
                    "/api/v1/actions/control",
                    json={
                        "device_code": "esp32-node-01",
                        "fan-01": {"action": "ON", "intensity": 50},
                    },
                )
                assert default_resp.status_code == 201
                assert default_resp.json()["scheduled_delay_sec"] == 3.0
                assert default_resp.json()["commands"][0]["status"] == "pending"
                # No immediate serial write while 3s delay is pending
                assert written_lines == []

                # 2. Rapidly change fan intensity within delay window (0.25s) -> debounces 50% -> 85%
                resp1 = await ac.post(
                    "/api/v1/actions/control",
                    json={
                        "device_code": "esp32-node-01",
                        "fan-01": {"action": "ON", "intensity": 40},
                        "delay_sec": 0.25,
                    },
                )
                assert resp1.status_code == 201
                await asyncio.sleep(0.05)

                resp2 = await ac.post(
                    "/api/v1/actions/control",
                    json={
                        "device_code": "esp32-node-01",
                        "fan-01": {"action": "ON", "intensity": 85},
                        "delay_sec": 0.25,
                    },
                )
                assert resp2.status_code == 201
                assert written_lines == []

                # Wait for 0.25s timer to fire
                await asyncio.sleep(0.4)
                assert len(written_lines) == 1
                dispatched = json.loads(written_lines[0])
                assert dispatched["actuator"] == "fan"
                assert dispatched["intensity"] == 85

                st = (await ac.get("/api/v1/actions/status?device_code=esp32-node-01")).json()
                assert st["fan"]["is_on"] is True
                assert st["fan"]["intensity"] == 85

        asyncio.run(_check_default_delay_and_debounce())
    finally:
        action_delay_scheduler.cancel_all()


def test_alerts_feed_and_sse_stream_pushes_threshold_alerts(client):
    # Post values matching HMI screenshot: T=24.2 (OK), H=43.4 (VƯỢT NGƯỠNG), Soil=57.0 (CẬN), Lux=278 (VƯỢT NGƯỠNG)
    tel = client.post(
        "/api/v1/sensors/telemetry",
        headers={"X-Device-Key": "test-esp32-key"},
        json={
            "device_code": "esp32-node-01",
            "temperature": 24.2,
            "air_humidity": 43.4,
            "soil_moisture": 57.0,
            "light_intensity": 278.0,
        },
    )
    assert tel.status_code == 200

    feed_resp = client.get("/api/v1/alerts?device_code=esp32-node-01")
    assert feed_resp.status_code == 200
    feed = feed_resp.json()
    by_metric = {a["metric"]: a for a in feed["active_alerts"]}
    assert by_metric["air_humidity"]["status_label"] == "VƯỢT NGƯỠNG"
    assert by_metric["air_humidity"]["severity"] == "critical"
    assert by_metric["light_intensity"]["status_label"] == "VƯỢT NGƯỠNG"
    assert by_metric["soil_moisture"]["status_label"] == "CẬN"
    assert by_metric["soil_moisture"]["severity"] == "warning"
    assert "temperature" not in by_metric
    assert feed["counts"]["critical"] == 2
    assert feed["counts"]["warning"] == 1

    # SSE /api/v1/alerts/stream pushes live alert event when telemetry crosses threshold
    from src.services.ws_manager import ws_manager

    async def _run_alert_sse():
        transport = httpx.ASGITransport(app=client.app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as ac:
            async def _push_alert_telemetry():
                for _ in range(50):
                    if ws_manager._channels["alerts"].get("esp32-node-01"):
                        break
                    await asyncio.sleep(0.02)
                post_resp = await ac.post(
                    "/api/v1/sensors/telemetry",
                    headers={"X-Device-Key": "test-esp32-key"},
                    json={
                        "device_code": "esp32-node-01",
                        "temperature": 36.5,
                        "air_humidity": 40.0,
                        "soil_moisture": 65.0,
                        "light_intensity": 600.0,
                    },
                )
                assert post_resp.status_code == 200

            pusher = asyncio.create_task(_push_alert_telemetry())
            events: list[tuple[str, dict]] = []
            async with ac.stream(
                "GET",
                "/api/v1/alerts/stream?device_code=esp32-node-01&max_events=2&heartbeat_sec=2.0",
                headers={"Accept": "text/event-stream"},
            ) as stream_resp:
                assert stream_resp.status_code == 200
                current_event = None
                async for line in stream_resp.aiter_lines():
                    if line.startswith("event:"):
                        current_event = line.split(":", 1)[1].strip()
                    elif line.startswith("data:"):
                        events.append((current_event or "message", json.loads(line.split(":", 1)[1].strip())))
            await pusher
            return events

    events = asyncio.run(_run_alert_sse())
    assert len(events) == 2
    assert events[0][0] == "alert"
    assert events[1][0] == "alert"
    live_metrics = {a["metric"]: a for a in events[1][1]["active_alerts"]}
    assert live_metrics["temperature"]["status_label"] == "VƯỢT NGƯỠNG"
    assert live_metrics["air_humidity"]["status_label"] == "VƯỢT NGƯỠNG"


def test_ai_realtime_monitoring_and_simulation_and_ai_camera_stream(client, monkeypatch):
    # 1. JSON snapshot from GET /api/v1/ai/realtime
    snap_resp = client.get("/api/v1/ai/realtime?device_code=esp32-node-01")
    assert snap_resp.status_code == 200
    snap = snap_resp.json()
    assert snap["device_code"] == "esp32-node-01"
    assert snap["overall_status"] in {"optimal", "attention", "critical"}
    assert 0.0 <= snap["overall_score"] <= 100.0
    assert snap["care_ai"]["model_version"] is not None
    assert "giai_doan.pt" in snap["models_loaded"]
    assert "suc_khoe.pt" in snap["models_loaded"]
    assert "ai_headline" in snap

    # 2. On-demand simulation via POST /api/v1/ai/predict
    sim_resp = client.post(
        "/api/v1/ai/predict",
        json={
            "plant_id": 1,
            "soil_moisture": 30.0,
            "temperature": 34.0,
            "air_humidity": 48.0,
            "light_intensity": 200.0,
            "plant_health_score": 85.0,
        },
    )
    assert sim_resp.status_code == 200
    sim = sim_resp.json()
    assert sim["stage_code"] == "vegetative"
    assert sim["should_water"] is True
    assert sim["should_turn_on_fan"] is True

    # 3. SSE /api/v1/ai/realtime pushes live ai_monitoring updates on telemetry
    from src.services.ws_manager import ws_manager

    async def _run_ai_sse():
        transport = httpx.ASGITransport(app=client.app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as ac:
            async def _push_good_telemetry():
                for _ in range(50):
                    if ws_manager._channels["ai_monitoring"].get("esp32-node-01"):
                        break
                    await asyncio.sleep(0.02)
                post_resp = await ac.post(
                    "/api/v1/sensors/telemetry",
                    headers={"X-Device-Key": "test-esp32-key"},
                    json={
                        "device_code": "esp32-node-01",
                        "temperature": 25.0,
                        "air_humidity": 68.0,
                        "soil_moisture": 65.0,
                        "light_intensity": 650.0,
                    },
                )
                assert post_resp.status_code == 200

            pusher = asyncio.create_task(_push_good_telemetry())
            events: list[tuple[str, dict]] = []
            async with ac.stream(
                "GET",
                "/api/v1/ai/realtime?device_code=esp32-node-01&max_events=2&heartbeat_sec=2.0",
                headers={"Accept": "text/event-stream"},
            ) as stream_resp:
                assert stream_resp.status_code == 200
                current_event = None
                async for line in stream_resp.aiter_lines():
                    if line.startswith("event:"):
                        current_event = line.split(":", 1)[1].strip()
                    elif line.startswith("data:"):
                        events.append((current_event or "message", json.loads(line.split(":", 1)[1].strip())))
            await pusher
            return events

    ai_events = asyncio.run(_run_ai_sse())
    assert len(ai_events) == 2
    assert ai_events[0][0] == "ai_monitoring"
    assert ai_events[1][0] == "ai_monitoring"
    assert ai_events[1][1]["environment"]["temperature"] == 25.0
    assert ai_events[1][1]["overall_status"] == "optimal"

    # 4. Live AI-annotated USB camera stream blocks index 0 and streams JPEG frames for index 1
    usb_service = get_usb_camera_service()
    monkeypatch.setattr(usb_service, "_open_capture", lambda idx: _FakeVideoCapture(idx))

    blocked = client.get("/api/v1/camera/usb/ai-stream?camera_index=0")
    assert blocked.status_code == 400

    gen = usb_service.iter_mjpeg_frames(
        camera_index=1,
        fps=10.0,
        frame_transform=lambda frame, seq: frame,
    )
    chunk = next(gen)
    gen.close()
    assert b"Content-Type: image/jpeg" in chunk

    # Verify /api/v1/camera/usb/ai-stream route returns multipart MJPEG first frame cleanly
    with client.stream("GET", "/api/v1/camera/usb/ai-stream?camera_index=1&fps=10") as stream_r:
        assert stream_r.status_code == 200
        assert "multipart/x-mixed-replace" in stream_r.headers["content-type"]
        first_bytes = next(stream_r.iter_bytes())
        assert b"--frame" in first_bytes or len(first_bytes) > 0


def test_emergency_stop_cancels_pending_turns_off_all_and_locks_manual(client, monkeypatch):
    from src.services.serial_service import serial_bridge

    written_lines: list[str] = []

    class _FakeSerial:
        is_open = True

        def write(self, data: bytes) -> int:
            written_lines.append(data.decode("utf-8"))
            return len(data)

        def flush(self) -> None:
            pass

    monkeypatch.setattr(serial_bridge, "_serial", _FakeSerial())
    monkeypatch.setattr(serial_bridge, "_active_port", "COM7")

    # Turn ON pump_1 & pump_2 immediately, and queue a 3s delayed fan ON command
    on_resp = client.post(
        "/api/v1/actions/control",
        json={
            "device_code": "esp32-node-01",
            "pump-01": {"action": "ON", "intensity": 90, "duration_sec": 20},
            "spray-01": {"action": "ON", "intensity": 75, "duration_sec": 15},
            "delay_sec": 0,
        },
    )
    assert on_resp.status_code == 201

    async def _queue_delayed_fan_then_estop():
        transport = httpx.ASGITransport(app=client.app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as ac:
            delayed = await ac.post(
                "/api/v1/actions/control",
                json={
                    "device_code": "esp32-node-01",
                    "fan-01": {"action": "ON", "intensity": 80},
                    "delay_sec": 0.4,
                },
            )
            assert delayed.status_code == 201
            written_lines.clear()

            # Trigger E-STOP with empty JSON body -> must execute with 0 delay & cancel pending fan task
            estop = await ac.post("/api/v1/actions/emergency-stop", json={})
            assert estop.status_code == 200
            body = estop.json()
            assert body["emergency_stopped"] is True
            assert body["care_mode"] == "manual"
            assert body["cancelled_pending_count"] >= 1
            assert body["status"]["fan"]["is_on"] is False
            assert body["status"]["pump_1"]["is_on"] is False
            assert body["status"]["pump_2"]["is_on"] is False
            assert all(c["action"] == "off" and c["status"] == "sent" for c in body["commands"])

            # Wait past 0.4s to prove cancelled delayed fan ON never executes
            await asyncio.sleep(0.5)
            st_later = (await ac.get("/api/v1/actions/status?device_code=esp32-node-01")).json()
            assert st_later["fan"]["is_on"] is False
            assert st_later["pump_1"]["is_on"] is False
            assert st_later["pump_2"]["is_on"] is False

    asyncio.run(_queue_delayed_fan_then_estop())

    # Subsequent hot/dry telemetry MUST NOT re-enable fan or pump because E-STOP locked care_mode='manual'
    tel = client.post(
        "/api/v1/sensors/telemetry",
        headers={"X-Device-Key": "test-esp32-key"},
        json={
            "device_code": "esp32-node-01",
            "temperature": 36.0,
            "air_humidity": 40.0,
            "soil_moisture": 25.0,
            "light_intensity": 200.0,
        },
    )
    assert tel.status_code == 200
    assert tel.json()["commands"] == []

    # Verify E-STOP critical log appears in /api/v1/alerts
    alerts = client.get("/api/v1/alerts?device_code=esp32-node-01").json()
    assert any(a["event_type"] == "emergency_stop" and a["severity"] == "critical" for a in alerts["history"])


def test_care_mode_switch_and_no_unintended_pump_when_ai_auto_disabled(client, monkeypatch):
    from src.core.config import get_settings

    settings = get_settings()
    monkeypatch.setattr(settings, "ai_auto_control_enabled", False)

    # Switch to AUTO mode while ai_auto_control_enabled=False (production safety default)
    auto_resp = client.post(
        "/api/v1/actions/mode",
        json={"device_code": "esp32-node-01", "mode": "AUTO"},
    )
    assert auto_resp.status_code == 200
    auto_body = auto_resp.json()
    assert auto_body["care_mode"] == "auto_ai"
    assert auto_body["ai_auto_control_enabled"] is False
    assert auto_body["status"]["care_mode"] == "auto_ai"

    # Send extremely dry/hot telemetry -> must NOT auto-turn on pump or fan!
    tel = client.post(
        "/api/v1/sensors/telemetry",
        headers={"X-Device-Key": "test-esp32-key"},
        json={
            "device_code": "esp32-node-01",
            "temperature": 37.5,
            "air_humidity": 38.0,
            "soil_moisture": 0.0,
            "light_intensity": 200.0,
        },
    )
    assert tel.status_code == 200
    assert tel.json()["commands"] == []

    # AI monitoring still produces live predictions/recommendations without actuating hardware
    ai_rt = client.get("/api/v1/ai/realtime?device_code=esp32-node-01")
    assert ai_rt.status_code == 200
    assert ai_rt.json()["care_mode"] == "auto_ai"
    assert ai_rt.json()["care_ai"]["should_water"] is True

    # Switch back to MANUAL mode via /api/v1/actions/mode
    manual_resp = client.post(
        "/api/v1/actions/mode",
        json={"device_code": "esp32-node-01", "mode": "MANUAL"},
    )
    assert manual_resp.status_code == 200
    assert manual_resp.json()["care_mode"] == "manual"


def test_manual_control_enforces_3s_delay_without_telemetry_stealing(client, monkeypatch):
    from src.core.config import get_settings
    from src.services.serial_service import serial_bridge

    settings = get_settings()
    monkeypatch.setattr(settings, "control_delay_seconds", 3.0)
    monkeypatch.setattr(settings, "ai_auto_control_enabled", False)

    written_lines: list[str] = []

    class _FakeSerial:
        is_open = True

        def write(self, data: bytes) -> int:
            written_lines.append(data.decode("utf-8"))
            return len(data)

        def flush(self) -> None:
            pass

    monkeypatch.setattr(serial_bridge, "_serial", _FakeSerial())
    monkeypatch.setattr(serial_bridge, "_active_port", "COM7")

    # Ensure manual mode and clean pump_1 state
    client.post("/api/v1/actions/mode", json={"device_code": "esp32-node-01", "mode": "manual"})
    client.post(
        "/api/v1/actions/control",
        json={"device_code": "esp32-node-01", "pump_1": {"action": "off"}, "delay_sec": 0},
    )
    written_lines.clear()

    async def _verify_3s_manual_delay():
        transport = httpx.ASGITransport(app=client.app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as ac:
            ctrl = await ac.post(
                "/api/v1/actions/control",
                json={
                    "device_code": "esp32-node-01",
                    "pump-01": {"action": "ON", "intensity": 85, "duration_sec": 10},
                },
            )
            assert ctrl.status_code == 201
            body = ctrl.json()
            assert body["scheduled_delay_sec"] == 3.0
            assert body["status"]["pump_1"]["is_on"] is False
            assert written_lines == []

            # Telemetry & polling before 3s MUST NOT steal or dispatch the delayed command
            await asyncio.sleep(0.2)
            tel = await ac.post(
                "/api/v1/sensors/telemetry",
                headers={"X-Device-Key": "test-esp32-key"},
                json={
                    "device_code": "esp32-node-01",
                    "temperature": 26.0,
                    "air_humidity": 65.0,
                    "soil_moisture": 50.0,
                    "light_intensity": 500.0,
                },
            )
            assert tel.status_code == 200
            assert tel.json()["commands"] == []

            polled = await ac.get(
                "/api/v1/actions/pending/esp32-node-01",
                headers={"X-Device-Key": "test-esp32-key"},
            )
            assert polled.status_code == 200
            assert polled.json() == []
            assert written_lines == []

            # Wait past 3.0s -> delayed command must now execute and update state & serial
            await asyncio.sleep(3.0)
            status_after = (await ac.get("/api/v1/actions/status?device_code=esp32-node-01")).json()
            assert status_after["pump_1"]["is_on"] is True
            assert status_after["pump_1"]["intensity"] == 85
            assert any('"actuator": "pump_1"' in line and '"action": "on"' in line for line in written_lines)

    asyncio.run(_verify_3s_manual_delay())


def test_control_servo_180_and_pump_12v_apis(client):
    # 1. Dedicated endpoint POST /api/v1/actions/servo (angle=90 -> 50% intensity)
    servo_resp = client.post(
        "/api/v1/actions/servo",
        json={
            "device_code": "esp32-node-01",
            "angle": 90,
            "delay_sec": 0,
            "reason": "Mở mái che Servo 90 độ từ Mobile App",
        },
    )
    assert servo_resp.status_code == 201
    servo_body = servo_resp.json()
    assert servo_body["commands"][0]["actuator"] == "servo"
    assert servo_body["commands"][0]["action"] == "on"
    assert servo_body["commands"][0]["angle"] == 90
    assert servo_body["status"]["servo"]["is_on"] is True
    assert servo_body["status"]["servo"]["angle"] == 90
    assert servo_body["status"]["by_id"]["servo-01"]["angle"] == 90

    # 2. Dedicated endpoint POST /api/v1/actions/pump-12v
    pump12v_resp = client.post(
        "/api/v1/actions/pump-12v",
        json={
            "device_code": "esp32-node-01",
            "action": "on",
            "intensity": 80,
            "duration_sec": 15,
            "delay_sec": 0,
            "reason": "Bật máy bơm nổi 12V từ Web",
        },
    )
    assert pump12v_resp.status_code == 201
    p_body = pump12v_resp.json()
    assert p_body["commands"][0]["actuator"] == "pump_2"
    assert p_body["commands"][0]["intensity"] == 80
    assert p_body["status"]["pump_2"]["is_on"] is True
    assert p_body["status"]["pump_2"]["intensity"] == 80

    # 3. Batch /control using aliases (pump_12v + servo_180)
    batch_resp = client.post(
        "/api/v1/actions/control",
        json={
            "device_code": "esp32-node-01",
            "pump_12v": {"action": "off"},
            "servo_180": {"angle": 180},
            "delay_sec": 0,
        },
    )
    assert batch_resp.status_code == 201
    b_status = batch_resp.json()["status"]
    assert b_status["pump_2"]["is_on"] is False
    assert b_status["servo"]["is_on"] is True
    assert b_status["servo"]["angle"] == 180

    # Ack commands from batch_resp before telemetry hardware report
    for cmd in batch_resp.json()["commands"]:
        ack_resp = client.post(
            f"/api/v1/actions/{cmd['id']}/ack",
            headers={"X-Device-Code": "esp32-node-01", "X-Device-Key": "test-esp32-key"},
            json={"status": "acked", "message": "OK"},
        )
        assert ack_resp.status_code == 200

    # 4. Telemetry from ESP32 updates servo_angle and pump_2 state
    tel = client.post(
        "/api/v1/sensors/telemetry",
        headers={"X-Device-Key": "test-esp32-key"},
        json={
            "device_code": "esp32-node-01",
            "soil_moisture": 55.0,
            "temperature": 27.0,
            "air_humidity": 65.0,
            "light_intensity": 450.0,
            "servo_on": True,
            "servo_angle": 45,
            "pump_2_on": True,
            "pump_2_intensity": 70,
        },
    )
    assert tel.status_code == 200
    st = client.get("/api/v1/actions/status?device_code=esp32-node-01").json()
    assert st["servo"]["is_on"] is True
    assert st["servo"]["angle"] == 45
    assert st["pump_2"]["is_on"] is True
    assert st["pump_2"]["intensity"] == 70

    # 5. Emergency stop closes servo (0 deg) and turns off pump_2
    estop = client.post("/api/v1/actions/emergency-stop", json={"device_code": "esp32-node-01"})
    assert estop.status_code == 200
    est_status = estop.json()["status"]
    assert est_status["servo"]["is_on"] is False
    assert est_status["servo"]["angle"] == 0
    assert est_status["pump_2"]["is_on"] is False
