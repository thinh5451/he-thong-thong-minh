"""WebSocket & SSE connection manager for real-time ESP32 & dashboard communication."""

from __future__ import annotations

import asyncio
import logging
from typing import Any, Optional

from fastapi import WebSocket

logger = logging.getLogger(__name__)


class WebSocketManager:
    """Manages active WebSocket connections and SSE subscribers for real-time updates."""

    def __init__(self) -> None:
        self.device_connections: dict[str, WebSocket] = {}
        self.dashboard_connections: set[WebSocket] = set()
        self._channels: dict[str, dict[str, set[asyncio.Queue[dict[str, Any]]]]] = {
            "environment": {},
            "actuator_status": {},
            "alerts": {},
            "ai_monitoring": {},
        }
        self._loop: Optional[asyncio.AbstractEventLoop] = None

    @property
    def _env_subscribers(self) -> dict[str, set[asyncio.Queue[dict[str, Any]]]]:
        return self._channels["environment"]

    @property
    def _actuator_subscribers(self) -> dict[str, set[asyncio.Queue[dict[str, Any]]]]:
        return self._channels["actuator_status"]

    def set_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    def _capture_loop(self) -> None:
        if self._loop is None:
            try:
                self._loop = asyncio.get_running_loop()
            except RuntimeError:
                pass

    async def connect_device(self, device_code: str, websocket: WebSocket) -> None:
        self._capture_loop()
        await websocket.accept()
        self.device_connections[device_code] = websocket
        logger.info("ESP32 WebSocket connected: %s", device_code)

    def disconnect_device(self, device_code: str) -> None:
        self.device_connections.pop(device_code, None)
        logger.info("ESP32 WebSocket disconnected: %s", device_code)

    async def connect_dashboard(self, websocket: WebSocket) -> None:
        self._capture_loop()
        await websocket.accept()
        self.dashboard_connections.add(websocket)

    def disconnect_dashboard(self, websocket: WebSocket) -> None:
        self.dashboard_connections.discard(websocket)

    def _subscribe(self, channel: str, device_code: str) -> asyncio.Queue[dict[str, Any]]:
        self._capture_loop()
        queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=50)
        self._channels.setdefault(channel, {}).setdefault(device_code, set()).add(queue)
        return queue

    def _unsubscribe(
        self, channel: str, device_code: str, queue: asyncio.Queue[dict[str, Any]]
    ) -> None:
        channel_map = self._channels.get(channel, {})
        subscribers = channel_map.get(device_code)
        if not subscribers:
            return
        subscribers.discard(queue)
        if not subscribers:
            channel_map.pop(device_code, None)

    async def _publish(self, channel: str, device_code: str, payload: dict[str, Any]) -> None:
        self._capture_loop()
        subscribers = self._channels.get(channel, {}).get(device_code)
        if not subscribers:
            return
        for queue in list(subscribers):
            if queue.full():
                try:
                    queue.get_nowait()
                except asyncio.QueueEmpty:
                    pass
            try:
                queue.put_nowait(payload)
            except asyncio.QueueFull:  # pragma: no cover
                pass

    def subscribe_environment(self, device_code: str) -> asyncio.Queue[dict[str, Any]]:
        return self._subscribe("environment", device_code)

    def unsubscribe_environment(
        self, device_code: str, queue: asyncio.Queue[dict[str, Any]]
    ) -> None:
        self._unsubscribe("environment", device_code, queue)

    async def publish_environment(self, device_code: str, payload: dict[str, Any]) -> None:
        await self._publish("environment", device_code, payload)

    def subscribe_actuator_status(self, device_code: str) -> asyncio.Queue[dict[str, Any]]:
        return self._subscribe("actuator_status", device_code)

    def unsubscribe_actuator_status(
        self, device_code: str, queue: asyncio.Queue[dict[str, Any]]
    ) -> None:
        self._unsubscribe("actuator_status", device_code, queue)

    async def publish_actuator_status(self, device_code: str, payload: dict[str, Any]) -> None:
        await self._publish("actuator_status", device_code, payload)

    def subscribe_alerts(self, device_code: str) -> asyncio.Queue[dict[str, Any]]:
        return self._subscribe("alerts", device_code)

    def unsubscribe_alerts(
        self, device_code: str, queue: asyncio.Queue[dict[str, Any]]
    ) -> None:
        self._unsubscribe("alerts", device_code, queue)

    async def publish_alerts(self, device_code: str, payload: dict[str, Any]) -> None:
        await self._publish("alerts", device_code, payload)

    def publish_alerts_threadsafe(self, device_code: str, payload: dict[str, Any]) -> None:
        if self._loop is not None and self._loop.is_running():
            asyncio.run_coroutine_threadsafe(
                self.publish_alerts(device_code, payload), self._loop
            )

    def subscribe_ai_monitoring(self, device_code: str) -> asyncio.Queue[dict[str, Any]]:
        return self._subscribe("ai_monitoring", device_code)

    def unsubscribe_ai_monitoring(
        self, device_code: str, queue: asyncio.Queue[dict[str, Any]]
    ) -> None:
        self._unsubscribe("ai_monitoring", device_code, queue)

    async def publish_ai_monitoring(self, device_code: str, payload: dict[str, Any]) -> None:
        await self._publish("ai_monitoring", device_code, payload)

    def publish_ai_monitoring_threadsafe(self, device_code: str, payload: dict[str, Any]) -> None:
        if self._loop is not None and self._loop.is_running():
            asyncio.run_coroutine_threadsafe(
                self.publish_ai_monitoring(device_code, payload), self._loop
            )

    def publish_environment_threadsafe(self, device_code: str, payload: dict[str, Any]) -> None:
        if self._loop is not None and self._loop.is_running():
            asyncio.run_coroutine_threadsafe(
                self.publish_environment(device_code, payload), self._loop
            )

    def publish_actuator_status_threadsafe(self, device_code: str, payload: dict[str, Any]) -> None:
        if self._loop is not None and self._loop.is_running():
            asyncio.run_coroutine_threadsafe(
                self.publish_actuator_status(device_code, payload), self._loop
            )

    def broadcast_dashboard_threadsafe(self, payload: dict[str, Any]) -> None:
        if self._loop is not None and self._loop.is_running():
            asyncio.run_coroutine_threadsafe(self.broadcast_dashboard(payload), self._loop)

    async def send_to_device(self, device_code: str, payload: dict[str, Any]) -> bool:
        ws = self.device_connections.get(device_code)
        if ws is None:
            return False
        try:
            await ws.send_json(payload)
            return True
        except Exception as exc:  # pragma: no cover
            logger.warning("Failed sending WS message to %s: %s", device_code, exc)
            self.disconnect_device(device_code)
            return False

    async def broadcast_dashboard(self, payload: dict[str, Any]) -> None:
        self._capture_loop()
        stale: list[WebSocket] = []
        for ws in list(self.dashboard_connections):
            try:
                await ws.send_json(payload)
            except Exception:  # pragma: no cover
                stale.append(ws)
        for ws in stale:
            self.dashboard_connections.discard(ws)


ws_manager = WebSocketManager()
