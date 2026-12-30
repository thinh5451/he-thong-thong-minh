"""External USB camera streaming, snapshot capture, and Vision AI endpoints (excludes built-in cam 0)."""

from datetime import date
import time
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from src.core.database import SessionLocal, get_db
from src.models.entities import CameraCapture, Device, Plant
from src.schemas.ai import CameraCaptureOut, UsbCameraDeviceOut, VisionAnalysisOut
from src.services.ai_monitoring_service import publish_ai_monitoring
from src.services.alert_service import publish_live_alerts
from src.services.care_service import get_care_service
from src.services.usb_camera_service import (
    DefaultCameraBlockedError,
    UsbCameraUnavailableError,
    get_usb_camera_service,
)
from src.services.vision_auto_control import vision_auto_controller
from src.services.ws_manager import ws_manager

router = APIRouter(prefix="/camera", tags=["USB Camera & Vision AI"])


@router.get("/usb/devices", response_model=list[UsbCameraDeviceOut])
def list_external_usb_cameras(
    max_scan: int = Query(default=5, ge=1, le=10),
) -> list[UsbCameraDeviceOut]:
    """Scan external USB cameras (index >= 1). Built-in laptop camera (index 0) is never probed."""
    return get_usb_camera_service().list_external_cameras(max_scan=max_scan)


@router.get("/usb/stream")
def stream_external_usb_camera(
    camera_index: Optional[int] = Query(
        default=None,
        description="External USB camera index (>= 1). Index 0 (default laptop cam) is rejected.",
    ),
    fps: float = Query(default=12.0, ge=1.0, le=30.0),
) -> StreamingResponse:
    """Stream live MJPEG video from an external USB camera to the Web UI."""
    usb_service = get_usb_camera_service()
    try:
        # Validate index before starting StreamingResponse so index 0 fails fast with HTTP 400
        resolved_index = usb_service.validate_external_index(
            camera_index if camera_index is not None else 1
        )
        generator = usb_service.iter_mjpeg_frames(camera_index=resolved_index, fps=fps)
        # Pull first frame eagerly so unavailable camera returns HTTP 503 instead of empty stream
        first_chunk = next(generator)
    except DefaultCameraBlockedError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except UsbCameraUnavailableError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc

    def _stream_with_first():
        yield first_chunk
        yield from generator

    return StreamingResponse(
        _stream_with_first(),
        media_type="multipart/x-mixed-replace; boundary=frame",
    )


@router.get("/usb/ai-stream")
def stream_external_usb_camera_with_ai(
    device_code: str = Query(default="esp32-node-01"),
    camera_index: Optional[int] = Query(
        default=None,
        description="External USB camera index (>= 1). Index 0 (default laptop cam) is rejected.",
    ),
    fps: float = Query(default=6.0, ge=1.0, le=20.0),
    analyze_every_n: int = Query(default=5, ge=1, le=30, description="Số frame giữa 2 lần chạy AI nhận diện."),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    """Stream live MJPEG video có vẽ khung nhận diện bệnh lá & sức khỏe cây AI thời gian thực."""
    plant_age_days: Optional[int] = None
    device = db.scalar(select(Device).where(Device.device_code == device_code))
    if device is not None and device.plant_id is not None:
        plant = db.get(Plant, device.plant_id)
        if plant is not None:
            plant_age_days = max(0, (date.today() - plant.planted_at).days)

    vision_analyzer = get_care_service().vision_analyzer
    cached: dict[str, Any] = {
        "metrics": None,
        "boxes": [],
        "care_mode": "manual",
        "last_mode_check": 0.0,
    }

    def _get_live_care_mode() -> str:
        now = time.monotonic()
        if (now - cached["last_mode_check"]) >= 1.0:
            cached["last_mode_check"] = now
            try:
                with SessionLocal() as mode_db:
                    dev = mode_db.scalar(
                        select(Device).where(Device.device_code == device_code)
                    )
                    if dev is not None and dev.plant_id is not None:
                        p = mode_db.get(Plant, dev.plant_id)
                        if p is not None and p.care_mode:
                            cached["care_mode"] = p.care_mode
            except Exception:
                pass
        return str(cached["care_mode"])

    def _annotate_frame(frame: Any, frame_seq: int) -> Any:
        care_mode = _get_live_care_mode()

        # Khi ở chế độ MANUAL: tạm dừng hoàn toàn Camera AI (không nhận diện, không can thiệp điều khiển)
        if care_mode != "auto_ai":
            if cached["metrics"] is not None:
                cached["metrics"] = None
                cached["boxes"] = []
                vision_auto_controller.reset_device_streaks(device_code)
            try:
                import cv2  # type: ignore

                canvas = frame.copy()
                h, w = canvas.shape[:2]
                overlay = canvas.copy()
                cv2.rectangle(overlay, (0, 0), (w, 38), (30, 30, 35), -1)
                cv2.addWeighted(overlay, 0.70, canvas, 0.30, 0, canvas)
                cv2.putText(
                    canvas,
                    "MANUAL - CAMERA AI TAM DUNG",
                    (10, 25),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.58,
                    (120, 200, 255),
                    2,
                    cv2.LINE_AA,
                )
                return canvas
            except Exception:
                return frame

        # Khi ở chế độ AUTO: chạy AI nhận diện và tự động điều khiển bình thường
        if cached["metrics"] is None or (frame_seq % analyze_every_n == 0):
            metrics, boxes = vision_analyzer.analyze_bgr_frame(
                frame, plant_age_days=plant_age_days
            )
            cached["metrics"] = metrics
            cached["boxes"] = boxes
            vision_auto_controller.process_detection(device_code, metrics)
        return vision_analyzer.annotate_bgr_frame(
            frame, cached["metrics"], cached["boxes"]
        )

    usb_service = get_usb_camera_service()
    try:
        resolved_index = usb_service.validate_external_index(
            camera_index if camera_index is not None else 1
        )
        generator = usb_service.iter_mjpeg_frames(
            camera_index=resolved_index,
            fps=fps,
            frame_transform=_annotate_frame,
        )
        first_chunk = next(generator)
    except DefaultCameraBlockedError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except UsbCameraUnavailableError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc

    def _stream_with_first():
        yield first_chunk
        yield from generator

    return StreamingResponse(
        _stream_with_first(),
        media_type="multipart/x-mixed-replace; boundary=frame",
    )


@router.post("/usb/capture", response_model=VisionAnalysisOut)
async def capture_from_external_usb_camera(
    device_code: str = Query(default="esp32-node-01"),
    camera_index: Optional[int] = Query(
        default=None,
        description="External USB camera index (>= 1). Index 0 (default laptop cam) is rejected.",
    ),
    db: Session = Depends(get_db),
) -> VisionAnalysisOut:
    """Capture a frame from external USB camera (index >= 1), run Vision AI, save to MySQL, and notify Web."""
    device = db.scalar(select(Device).where(Device.device_code == device_code))
    if device is None:
        raise HTTPException(status_code=404, detail=f"Device '{device_code}' is not registered.")

    usb_service = get_usb_camera_service()
    try:
        used_index, jpg_bytes = usb_service.capture_jpeg(camera_index=camera_index)
    except DefaultCameraBlockedError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except UsbCameraUnavailableError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc

    result = get_care_service().process_camera_upload(
        db=db,
        device=device,
        image_bytes=jpg_bytes,
        filename=f"usb_cam_{used_index}.jpg",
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


@router.get("/captures", response_model=list[CameraCaptureOut])
def list_camera_captures(
    device_code: Optional[str] = Query(default=None),
    limit: int = Query(default=20, ge=1, le=200),
    db: Session = Depends(get_db),
) -> list[CameraCaptureOut]:
    """Return captured USB camera images & Vision AI results for Web gallery."""
    stmt = select(CameraCapture).order_by(desc(CameraCapture.captured_at), desc(CameraCapture.id)).limit(limit)
    if device_code is not None:
        device = db.scalar(select(Device).where(Device.device_code == device_code))
        if device is None:
            return []
        stmt = stmt.where(CameraCapture.device_id == device.id)

    rows = db.scalars(stmt).all()
    return [CameraCaptureOut.model_validate(r) for r in rows]
