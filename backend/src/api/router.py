"""Root API v1 router (focused on Sensors, Actions History, USB Camera, and Health)."""

from fastapi import APIRouter

from src.api.routes import actions, ai, alerts, camera, health, sensors

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(sensors.router)
api_router.include_router(actions.router)
api_router.include_router(alerts.router)
api_router.include_router(ai.router)
api_router.include_router(camera.router)
