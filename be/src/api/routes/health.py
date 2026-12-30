"""Health and system status endpoints."""

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from src.core.config import get_settings
from src.core.database import get_db
from src.services.serial_service import serial_bridge

router = APIRouter(tags=["Health"])


@router.get("/health")
def health_check(db: Session = Depends(get_db)) -> dict[str, str]:
    """Verify API availability and MySQL database connectivity."""
    settings = get_settings()
    db.execute(text("SELECT 1"))
    return {
        "status": "ok",
        "app": settings.app_name,
        "database": "connected",
        "usb_serial": serial_bridge.status_label,
    }
