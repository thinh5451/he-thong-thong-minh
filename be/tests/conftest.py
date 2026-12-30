"""Pytest configuration using an isolated in-memory/temp database to test API & AI flows."""

from pathlib import Path
import os

import pytest
from fastapi.testclient import TestClient

# Configure isolated test paths and SQLite test URL before importing src.main
@pytest.fixture(scope="session")
def test_env(tmp_path_factory):
    tmp_dir: Path = tmp_path_factory.mktemp("smart_plant_test")
    db_file = tmp_dir / "test.db"
    os.environ["DATABASE_URL"] = f"sqlite:///{db_file.as_posix()}"
    os.environ["UPLOAD_DIR"] = str(tmp_dir / "captures")
    os.environ["MODEL_DIR"] = str(tmp_dir / "models")
    os.environ["MQTT_ENABLED"] = "false"
    os.environ["SERIAL_ENABLED"] = "false"
    os.environ["CONTROL_DELAY_SECONDS"] = "0"
    os.environ["AI_AUTO_CONTROL_ENABLED"] = "true"
    os.environ["DEFAULT_CARE_MODE"] = "auto_ai"
    os.environ["ESP32_DEFAULT_API_KEY"] = "test-esp32-key"
    return tmp_dir


@pytest.fixture(scope="session")
def client(test_env):
    from src.core.config import get_settings

    get_settings.cache_clear()
    from src.main import create_app

    app = create_app()
    with TestClient(app) as test_client:
        yield test_client
