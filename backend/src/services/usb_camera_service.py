"""External USB camera capture & MJPEG streaming service (excludes built-in laptop camera index 0)."""

from __future__ import annotations

from collections.abc import Callable, Generator
from functools import lru_cache
import sys
import threading
import time
from typing import Any, Optional

from src.core.config import get_settings
from src.schemas.ai import UsbCameraDeviceOut

try:
    import cv2  # type: ignore
except ImportError:  # pragma: no cover
    cv2 = None


class DefaultCameraBlockedError(ValueError):
    """Raised when caller attempts to access built-in laptop camera (index 0)."""


class UsbCameraUnavailableError(RuntimeError):
    """Raised when an external USB camera cannot be opened or read."""


class UsbCameraService:
    """Manages external USB cameras (index >= 1), strictly blocking built-in camera index 0."""

    def __init__(self) -> None:
        self._locks: dict[int, threading.Lock] = {}
        self._global_lock = threading.Lock()
        self._active_streams: dict[int, int] = {}
        self._latest_frames: dict[int, tuple[float, bytes]] = {}

    def _get_lock(self, camera_index: int) -> threading.Lock:
        with self._global_lock:
            if camera_index not in self._locks:
                self._locks[camera_index] = threading.Lock()
            return self._locks[camera_index]

    @staticmethod
    def validate_external_index(camera_index: int) -> int:
        """Ensure camera_index targets an external USB camera (index >= 1), never built-in index 0."""
        settings = get_settings()
        if camera_index < 0:
            raise DefaultCameraBlockedError("Chỉ số camera không hợp lệ (phải >= 1).")
        if settings.usb_camera_exclude_default and camera_index == 0:
            raise DefaultCameraBlockedError(
                "Không sử dụng camera mặc định của máy (index 0). "
                "Vui lòng dùng camera USB ngoài (camera_index >= 1)."
            )
        return camera_index

    @staticmethod
    def _open_capture(camera_index: int) -> Any:
        if cv2 is None:
            raise UsbCameraUnavailableError("OpenCV (cv2) chưa được cài đặt.")
        if sys.platform.startswith("win") and hasattr(cv2, "CAP_DSHOW"):
            cap = cv2.VideoCapture(camera_index, cv2.CAP_DSHOW)
            if cap is not None and cap.isOpened():
                return cap
            if cap is not None:
                cap.release()
        return cv2.VideoCapture(camera_index)

    def list_external_cameras(self, max_scan: Optional[int] = None) -> list[UsbCameraDeviceOut]:
        """Scan indices 1..max_scan for external USB cameras (never probes index 0)."""
        if cv2 is None:
            return []

        settings = get_settings()
        limit = max_scan if max_scan is not None else settings.usb_camera_max_scan
        devices: list[UsbCameraDeviceOut] = []

        for idx in range(1, max(1, limit) + 1):
            lock = self._get_lock(idx)
            # If already streaming on this index, report it directly without stealing the handle
            if self._active_streams.get(idx, 0) > 0:
                devices.append(
                    UsbCameraDeviceOut(
                        camera_index=idx,
                        name=f"USB External Camera #{idx} (Streaming)",
                        width=640,
                        height=480,
                        backend="CAP_DSHOW" if sys.platform.startswith("win") else "CAP_ANY",
                    )
                )
                continue

            with lock:
                cap = self._open_capture(idx)
                try:
                    if cap is not None and cap.isOpened():
                        ok, frame = cap.read()
                        if ok and frame is not None:
                            height, width = frame.shape[:2]
                            backend = (
                                cap.getBackendName()
                                if hasattr(cap, "getBackendName")
                                else ("CAP_DSHOW" if sys.platform.startswith("win") else "CAP_ANY")
                            )
                            devices.append(
                                UsbCameraDeviceOut(
                                    camera_index=idx,
                                    name=f"USB External Camera #{idx}",
                                    width=int(width),
                                    height=int(height),
                                    backend=str(backend),
                                )
                            )
                finally:
                    if cap is not None:
                        cap.release()

        return devices

    def capture_jpeg(self, camera_index: Optional[int] = None) -> tuple[int, bytes]:
        """Capture one JPEG frame from an external USB camera (index >= 1)."""
        settings = get_settings()
        idx = self.validate_external_index(
            settings.usb_camera_index if camera_index is None else camera_index
        )

        # Reuse latest frame if a live MJPEG stream is actively updating this camera
        cached = self._latest_frames.get(idx)
        if cached is not None and (time.monotonic() - cached[0]) < 1.5 and self._active_streams.get(idx, 0) > 0:
            return idx, cached[1]

        lock = self._get_lock(idx)
        with lock:
            cap = self._open_capture(idx)
            try:
                if cap is None or not cap.isOpened():
                    raise UsbCameraUnavailableError(
                        f"Không mở được camera USB ngoài tại index={idx}. "
                        "Hãy kiểm tra dây USB hoặc thử camera_index khác (>= 1)."
                    )
                # Warm up 2 frames for auto-exposure stability
                frame = None
                for _ in range(3):
                    ok, candidate = cap.read()
                    if ok and candidate is not None:
                        frame = candidate
                if frame is None:
                    raise UsbCameraUnavailableError(
                        f"Camera USB index={idx} không trả về khung hình hợp lệ."
                    )

                ok_enc, buf = cv2.imencode(".jpg", frame, [int(cv2.IMWRITE_JPEG_QUALITY), 90])
                if not ok_enc:
                    raise UsbCameraUnavailableError("Lỗi mã hóa khung hình JPEG từ camera USB.")
                jpg_bytes = buf.tobytes()
                self._latest_frames[idx] = (time.monotonic(), jpg_bytes)
                return idx, jpg_bytes
            finally:
                if cap is not None:
                    cap.release()

    def iter_mjpeg_frames(
        self,
        camera_index: Optional[int] = None,
        fps: float = 12.0,
        frame_transform: Optional[Callable[[Any, int], Any]] = None,
    ) -> Generator[bytes, None, None]:
        """Yield MJPEG multipart frames from an external USB camera (index >= 1)."""
        settings = get_settings()
        idx = self.validate_external_index(
            settings.usb_camera_index if camera_index is None else camera_index
        )
        interval = 1.0 / max(1.0, min(fps, 30.0))

        with self._global_lock:
            self._active_streams[idx] = self._active_streams.get(idx, 0) + 1

        cap = None
        lock = self._get_lock(idx)
        frame_seq = 0
        try:
            with lock:
                cap = self._open_capture(idx)
            if cap is None or not cap.isOpened():
                raise UsbCameraUnavailableError(
                    f"Không mở được luồng camera USB ngoài tại index={idx}."
                )

            while True:
                with lock:
                    ok, frame = cap.read()
                if not ok or frame is None:
                    time.sleep(0.1)
                    continue

                if frame_transform is not None:
                    frame = frame_transform(frame, frame_seq)
                frame_seq += 1

                ok_enc, buf = cv2.imencode(".jpg", frame, [int(cv2.IMWRITE_JPEG_QUALITY), 90])
                if not ok_enc:
                    continue
                jpg_bytes = buf.tobytes()
                self._latest_frames[idx] = (time.monotonic(), jpg_bytes)
                yield (
                    b"--frame\r\n"
                    b"Content-Type: image/jpeg\r\n\r\n" + jpg_bytes + b"\r\n"
                )
                time.sleep(interval)
        finally:
            if cap is not None:
                with lock:
                    cap.release()
            with self._global_lock:
                remaining = self._active_streams.get(idx, 1) - 1
                if remaining <= 0:
                    self._active_streams.pop(idx, None)
                else:
                    self._active_streams[idx] = remaining


@lru_cache
def get_usb_camera_service() -> UsbCameraService:
    return UsbCameraService()
