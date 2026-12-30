"""Debounced Vision AI auto-control rules for live USB camera stream.

Only executes actuator commands when the plant is in `auto_ai` (AUTO) mode.
In `manual` mode or after E-STOP, detections are strictly observe-only.
"""

from __future__ import annotations

import logging
import threading
import time
from dataclasses import dataclass, field
from typing import Optional

from sqlalchemy import select

from src.ai.vision_analyzer import STAGE_YOLO_TO_CANONICAL, VisionMetrics
from src.core.database import SessionLocal
from src.models.entities import CareLog, ControlCommand, Device, GrowthStage, Plant
from src.services.care_service import get_care_service

logger = logging.getLogger(__name__)

# Debounce & safety parameters
CONFIRM_CONSECUTIVE_FRAMES = 3
MIN_HEALTH_CONF_FOR_ACTION = 0.45
DISEASE_ACTION_COOLDOWN_SEC = 180.0
STAGE_LOG_COOLDOWN_SEC = 300.0
SPRAY_DURATION_SEC = 8


@dataclass
class _DeviceVisionState:
    last_stage_label: Optional[str] = None
    stage_streak: int = 0
    last_stage_log_at: float = 0.0

    last_health_label: Optional[str] = None
    health_streak: int = 0
    health_cooldowns: dict[str, float] = field(default_factory=dict)


def _extract_raw_label_and_conf(detections: list[str]) -> tuple[Optional[str], float]:
    """Parse entries like 'benh_dom_la (84%)' into ('benh_dom_la', 0.84)."""
    if not detections:
        return None, 0.0
    first = detections[0].strip()
    if "(" in first and "%)" in first:
        lbl = first.split("(", 1)[0].strip().lower()
        pct_str = first.split("(", 1)[1].split("%)", 1)[0].strip()
        try:
            return lbl, float(pct_str) / 100.0
        except ValueError:
            return lbl, 0.0
    return first.lower(), 0.0


class VisionAutoController:
    """Thread-safe controller mapping stable YOLO11 detections to safe actuator commands."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._states: dict[str, _DeviceVisionState] = {}

    def reset_device_streaks(self, device_code: str) -> None:
        """Reset debounce streaks (used when switching to MANUAL so AI cannot carry over stale counts)."""
        with self._lock:
            st = self._states.get(device_code)
            if st is not None:
                st.last_stage_label = None
                st.stage_streak = 0
                st.last_health_label = None
                st.health_streak = 0

    def process_detection(self, device_code: str, metrics: VisionMetrics) -> list[str]:
        """Evaluate one VisionMetrics snapshot; returns list of triggered action descriptions."""
        now = time.monotonic()
        stage_lbl, stage_conf = _extract_raw_label_and_conf(metrics.stage_detections)
        health_lbl, health_conf = _extract_raw_label_and_conf(metrics.health_detections)

        stage_to_apply: Optional[tuple[str, float]] = None
        health_to_act: Optional[tuple[str, float]] = None

        with self._lock:
            st = self._states.setdefault(device_code, _DeviceVisionState())

            # Debounce growth stage
            if stage_lbl and stage_conf >= 0.45:
                if stage_lbl == st.last_stage_label:
                    st.stage_streak += 1
                else:
                    st.last_stage_label = stage_lbl
                    st.stage_streak = 1
                if (
                    st.stage_streak >= CONFIRM_CONSECUTIVE_FRAMES
                    and (now - st.last_stage_log_at) >= STAGE_LOG_COOLDOWN_SEC
                ):
                    stage_to_apply = (stage_lbl, stage_conf)
                    st.last_stage_log_at = now
            else:
                st.last_stage_label = None
                st.stage_streak = 0

            # Debounce leaf health disease/pest
            if health_lbl in {"benh_dom_la", "benh_thoi_la", "la_sau_hai"} and health_conf >= MIN_HEALTH_CONF_FOR_ACTION:
                if health_lbl == st.last_health_label:
                    st.health_streak += 1
                else:
                    st.last_health_label = health_lbl
                    st.health_streak = 1
                last_fired = st.health_cooldowns.get(health_lbl, 0.0)
                if (
                    st.health_streak >= CONFIRM_CONSECUTIVE_FRAMES
                    and (now - last_fired) >= DISEASE_ACTION_COOLDOWN_SEC
                ):
                    health_to_act = (health_lbl, health_conf)
                    st.health_cooldowns[health_lbl] = now
            else:
                st.last_health_label = health_lbl
                st.health_streak = 0

        if stage_to_apply is None and health_to_act is None:
            return []

        return self._apply_in_db(device_code, stage_to_apply, health_to_act)

    def _apply_in_db(
        self,
        device_code: str,
        stage_to_apply: Optional[tuple[str, float]],
        health_to_act: Optional[tuple[str, float]],
    ) -> list[str]:
        triggered: list[str] = []
        care_service = get_care_service()

        db = SessionLocal()
        try:
            device = db.scalar(select(Device).where(Device.device_code == device_code))
            if device is None or device.plant_id is None:
                return triggered

            plant = db.get(Plant, device.plant_id)
            if plant is None:
                return triggered

            # 1. Sync growth stage (only in auto_ai mode to avoid overriding manual settings)
            if stage_to_apply is not None and plant.care_mode == "auto_ai":
                raw_stage, s_conf = stage_to_apply
                canonical = STAGE_YOLO_TO_CANONICAL.get(raw_stage, raw_stage)
                stage_row = db.scalar(
                    select(GrowthStage).where(
                        GrowthStage.species_id == plant.species_id,
                        GrowthStage.stage_code == canonical,
                    )
                )
                if stage_row is not None and plant.current_stage_id != stage_row.id:
                    plant.current_stage_id = stage_row.id
                    msg = f"AI phát hiện chuyển giai đoạn: {stage_row.stage_name} ({raw_stage}, {s_conf * 100:.0f}%)."
                    db.add(
                        CareLog(
                            plant_id=plant.id,
                            event_type="stage_auto_detected",
                            severity="info",
                            message=msg,
                        )
                    )
                    triggered.append(msg)
                elif raw_stage == "thu_hoach":
                    msg = f"Cây đã đến kỳ thu hoạch ({s_conf * 100:.0f}%)."
                    db.add(
                        CareLog(
                            plant_id=plant.id,
                            event_type="harvest_ready",
                            severity="warning",
                            message=msg,
                        )
                    )
                    triggered.append(msg)

            # 2. Execute safe health-based actuator commands (strictly auto_ai only)
            if health_to_act is not None and plant.care_mode == "auto_ai":
                h_lbl, h_conf = health_to_act
                commands_plan: list[tuple[str, str, int, Optional[int], str]] = []

                if h_lbl == "benh_dom_la":
                    commands_plan = [
                        ("fan", "on", 75, None, f"AI ({h_conf * 100:.0f}%): Bệnh đốm lá -> bật quạt giảm ẩm bề mặt lá."),
                        ("pump_2", "on", 80, SPRAY_DURATION_SEC, f"AI ({h_conf * 100:.0f}%): Bệnh đốm lá -> phun chế phẩm sinh học {SPRAY_DURATION_SEC}s."),
                    ]
                    severity = "warning"
                elif h_lbl == "benh_thoi_la":
                    commands_plan = [
                        ("pump_1", "off", 0, None, f"AI ({h_conf * 100:.0f}%): Bệnh thối lá -> ngắt tưới nước tránh úng rễ."),
                        ("fan", "on", 100, None, f"AI ({h_conf * 100:.0f}%): Bệnh thối lá -> bật quạt tối đa làm thoáng tán lá."),
                    ]
                    severity = "critical"
                elif h_lbl == "la_sau_hai":
                    commands_plan = [
                        ("pump_2", "on", 85, SPRAY_DURATION_SEC, f"AI ({h_conf * 100:.0f}%): Phát hiện sâu hại -> phun thuốc sinh học {SPRAY_DURATION_SEC}s."),
                    ]
                    severity = "warning"
                else:
                    severity = "info"

                for actuator, action, intensity, duration_sec, reason in commands_plan:
                    cmd = ControlCommand(
                        device_id=device.id,
                        plant_id=plant.id,
                        source="ai_auto",
                        actuator=actuator,
                        action=action,
                        intensity=intensity,
                        duration_sec=duration_sec,
                        status="pending",
                        reason=reason,
                    )
                    db.add(cmd)
                    db.flush()
                    care_service.sync_actuator_state(
                        db=db,
                        device=device,
                        actuator=actuator,
                        is_on=(action == "on"),
                        intensity=intensity,
                        duration_sec=duration_sec,
                        source="ai_auto",
                        command_id=cmd.id,
                    )
                    triggered.append(reason)

                if commands_plan:
                    db.add(
                        CareLog(
                            plant_id=plant.id,
                            event_type=f"vision_{h_lbl}",
                            severity=severity,
                            message=f"AI thị giác kích hoạt xử lý {h_lbl} ({h_conf * 100:.0f}%) ở chế độ AUTO.",
                        )
                    )

            if triggered:
                db.commit()
                for line in triggered:
                    logger.info("[VisionAutoControl %s] %s", device_code, line)
        except Exception as exc:
            db.rollback()
            logger.warning("[VisionAutoControl %s] Lỗi xử lý: %s", device_code, exc)
        finally:
            db.close()

        return triggered


vision_auto_controller = VisionAutoController()
