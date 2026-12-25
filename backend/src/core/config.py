"""Application configuration loaded from environment variables."""

from functools import lru_cache
from pathlib import Path
from typing import Optional
from urllib.parse import quote_plus

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    """Runtime settings for the Smart Plant Care AI Backend."""

    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Application
    app_name: str = "Smart Plant Care AI Backend"
    app_env: str = "development"
    debug: bool = True
    api_v1_prefix: str = "/api/v1"
    host: str = "0.0.0.0"
    port: int = 8000

    # MySQL Database
    mysql_host: str = "127.0.0.1"
    mysql_port: int = 3306
    mysql_user: str = "root"
    mysql_password: str = ""
    mysql_database: str = "smart_plant_care"
    database_url: Optional[str] = None

    # Storage & AI Model Paths
    upload_dir: str = "storage/captures"
    model_dir: str = "storage/models"
    vision_model_path: Optional[str] = Field(default=None, alias="VISION_ONNX_MODEL_PATH")
    stage_yolo_model_path: str = "growth_stages_yolo11n.pt"
    health_yolo_model_path: str = "leaf_health_yolo11n_cls.pt"
    yolo_confidence_threshold: float = 0.30

    # External USB Camera (index >= 1; index 0 default laptop cam is blocked)
    usb_camera_index: int = 1
    usb_camera_max_scan: int = 5
    usb_camera_exclude_default: bool = True

    # ESP32 Security
    esp32_default_api_key: str = "esp32-secret-key-change-me"
    require_device_api_key: bool = True

    # USB Serial (ESP32 direct USB cable connection, no WiFi/HTTP required)
    serial_enabled: bool = True
    serial_port: Optional[str] = None
    serial_baudrate: int = 115200

    # MQTT (optional alongside HTTP & WebSocket)
    mqtt_enabled: bool = False
    mqtt_broker_host: str = "127.0.0.1"
    mqtt_broker_port: int = 1883
    mqtt_username: Optional[str] = None
    mqtt_password: Optional[str] = None
    mqtt_topic_prefix: str = "smartplant"

    # AI Automation Guardrails
    ai_auto_control_enabled: bool = False
    default_care_mode: str = "manual"
    ai_min_confidence_for_auto_action: float = 0.55
    ai_command_cooldown_seconds: int = 30
    manual_override_seconds: int = 600
    control_delay_seconds: float = 3.0
    pump_cooldown_seconds: int = 180
    max_pump_duration_seconds: int = 30

    @property
    def sqlalchemy_database_url(self) -> str:
        """Build the MySQL SQLAlchemy URL unless an explicit DATABASE_URL is provided."""
        if self.database_url:
            return self.database_url
        user = quote_plus(self.mysql_user)
        password = quote_plus(self.mysql_password)
        return (
            f"mysql+pymysql://{user}:{password}"
            f"@{self.mysql_host}:{self.mysql_port}/{self.mysql_database}"
            "?charset=utf8mb4"
        )

    @property
    def upload_path(self) -> Path:
        path = Path(self.upload_dir)
        return path if path.is_absolute() else BASE_DIR / path

    @property
    def model_path(self) -> Path:
        path = Path(self.model_dir)
        return path if path.is_absolute() else BASE_DIR / path


@lru_cache
def get_settings() -> Settings:
    return Settings()
