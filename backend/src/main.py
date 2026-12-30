"""FastAPI entrypoint for the Smart Plant Care AI Backend."""

import asyncio
from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import select

from src.api.router import api_router
from src.api.routes import ws
from src.core.config import get_settings
from src.core.database import SessionLocal, init_db
from src.models.entities import ActuatorState, ControlCommand, utcnow
from src.services.care_service import get_care_service
from src.services.action_delay_service import action_delay_scheduler
from src.services.mqtt_service import mqtt_bridge
from src.services.seed_service import seed_initial_data
from src.services.serial_service import serial_bridge
from src.services.ws_manager import ws_manager

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)


@asynccontextmanager
async def lifespan(_: FastAPI):
    settings = get_settings()
    settings.upload_path.mkdir(parents=True, exist_ok=True)
    settings.model_path.mkdir(parents=True, exist_ok=True)

    init_db()
    with SessionLocal() as db:
        seed_initial_data(db)
        # Expire leftover pending commands & stale ai_auto states from previous sessions so
        # restarting the backend never turns pumps/fans on automatically on reconnect.
        stale_pending = db.scalars(
            select(ControlCommand).where(ControlCommand.status == "pending")
        ).all()
        for cmd in stale_pending:
            cmd.status = "expired"
            cmd.ack_message = "Expired automatically on backend startup"
            cmd.acked_at = utcnow()
        stale_auto_states = db.scalars(
            select(ActuatorState).where(
                ActuatorState.is_on.is_(True),
                ActuatorState.source == "ai_auto",
            )
        ).all()
        for st in stale_auto_states:
            st.is_on = False
            st.intensity = 0
            st.duration_sec = None
            st.auto_off_at = None
        if stale_pending or stale_auto_states:
            db.commit()

    ws_manager.set_loop(asyncio.get_running_loop())

    # Warm up AI modules (trains/loads RandomForest care model & vision analyzer)
    get_care_service()
    mqtt_bridge.start()
    serial_bridge.start()
    try:
        yield
    finally:
        action_delay_scheduler.cancel_all()
        serial_bridge.stop()
        mqtt_bridge.stop()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version="1.0.0",
        description=(
            "Backend hệ thống giám sát & chăm sóc cây theo giai đoạn sinh trưởng "
            "tích hợp AI (Computer Vision + Stage-Aware ML), MySQL và ESP32."
        ),
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origin_regex=".*",
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        allow_private_network=True,
        expose_headers=["*"],
    )

    app.include_router(api_router, prefix=settings.api_v1_prefix)
    app.include_router(ws.router)

    settings.upload_path.mkdir(parents=True, exist_ok=True)
    app.mount("/captures", StaticFiles(directory=str(settings.upload_path)), name="captures")

    return app


app = create_app()


if __name__ == "__main__":
    import uvicorn

    settings = get_settings()
    uvicorn.run(
        "src.main:app",
        host=settings.host,
        port=settings.port,
        reload=settings.debug,
    )
