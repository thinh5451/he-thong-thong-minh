"""Authentication helpers for ESP32 network devices."""

from fastapi import Depends, Header, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from src.core.config import get_settings
from src.core.database import get_db
from src.models.entities import Device


def verify_esp32_device(
    device_code: str,
    x_device_key: str | None = Header(default=None, alias="X-Device-Key"),
    db: Session = Depends(get_db),
) -> Device:
    """Resolve an ESP32 device by code and validate its API key when enabled."""
    device = db.scalar(select(Device).where(Device.device_code == device_code))
    if device is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Device '{device_code}' is not registered.",
        )

    settings = get_settings()
    if settings.require_device_api_key:
        if not x_device_key or x_device_key != device.api_key:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or missing X-Device-Key header.",
            )
    return device
