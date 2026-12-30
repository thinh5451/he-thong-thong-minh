"""Stage-aware Machine Learning & Agronomic Rule AI module for plant care decisions."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Optional

import joblib
import numpy as np
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor

from src.schemas.ai import CareDecisionOut


@dataclass(slots=True)
class StageThresholds:
    stage_code: str
    stage_order: int
    soil_moisture_min: float
    soil_moisture_max: float
    temp_min: float
    temp_max: float
    air_humidity_min: float
    air_humidity_max: float
    light_min: float
    light_max: float
    default_pump_duration_sec: int = 8


@dataclass(slots=True)
class CareInput:
    soil_moisture: float
    temperature: float
    air_humidity: float
    light_intensity: float
    thresholds: StageThresholds
    plant_health_score: float = 85.0


DEFAULT_THRESHOLDS = StageThresholds(
    stage_code="vegetative",
    stage_order=3,
    soil_moisture_min=55.0,
    soil_moisture_max=75.0,
    temp_min=20.0,
    temp_max=30.0,
    air_humidity_min=60.0,
    air_humidity_max=80.0,
    light_min=300.0,
    light_max=850.0,
    default_pump_duration_sec=8,
)


class StageAwareCarePredictor:
    """Predicts pump, grow-light, ventilation fan, and mister actions by growth stage.

    Uses scikit-learn RandomForest models trained on normalized stage-deviation features,
    paired with safety/agronomic guardrails to guarantee safe irrigation and climate control.
    """

    MODEL_VERSION = "rf_stage_care_v1.0"
    FEATURE_NAMES = (
        "soil_deficit",
        "soil_excess",
        "temp_excess",
        "temp_deficit",
        "humidity_deficit",
        "light_deficit",
        "stage_order",
        "health_score_norm",
    )

    def __init__(self, model_dir: str | Path, max_pump_duration_sec: int = 30) -> None:
        self.model_dir = Path(model_dir)
        self.model_path = self.model_dir / "care_model.joblib"
        self.max_pump_duration_sec = max_pump_duration_sec
        self._water_clf: Optional[RandomForestClassifier] = None
        self._light_clf: Optional[RandomForestClassifier] = None
        self._fan_clf: Optional[RandomForestClassifier] = None
        self._mister_clf: Optional[RandomForestClassifier] = None
        self._pump_reg: Optional[RandomForestRegressor] = None
        self._load_or_train()

    def _load_or_train(self) -> None:
        if self.model_path.exists():
            bundle = joblib.load(self.model_path)
            self._water_clf = bundle["water_clf"]
            self._light_clf = bundle["light_clf"]
            self._fan_clf = bundle["fan_clf"]
            self._mister_clf = bundle["mister_clf"]
            self._pump_reg = bundle["pump_reg"]
            return
        self.train_and_save()

    def train_and_save(self, extra_samples: Optional[tuple[np.ndarray, np.ndarray]] = None) -> dict[str, float]:
        """Train (or retrain) the care decision RandomForest models and persist to disk."""
        X, y_actions, y_duration = self._generate_synthetic_agronomic_dataset(n_samples=1600)

        if extra_samples is not None and len(extra_samples[0]) > 0:
            X_extra, y_extra = extra_samples
            X = np.vstack([X, X_extra])
            y_actions = np.vstack([y_actions, y_extra[:, :4]])
            y_duration = np.concatenate([y_duration, y_extra[:, 4]])

        self._water_clf = RandomForestClassifier(n_estimators=80, max_depth=8, random_state=42)
        self._light_clf = RandomForestClassifier(n_estimators=60, max_depth=7, random_state=42)
        self._fan_clf = RandomForestClassifier(n_estimators=60, max_depth=7, random_state=42)
        self._mister_clf = RandomForestClassifier(n_estimators=60, max_depth=7, random_state=42)
        self._pump_reg = RandomForestRegressor(n_estimators=80, max_depth=8, random_state=42)

        self._water_clf.fit(X, y_actions[:, 0])
        self._light_clf.fit(X, y_actions[:, 1])
        self._fan_clf.fit(X, y_actions[:, 2])
        self._mister_clf.fit(X, y_actions[:, 3])
        self._pump_reg.fit(X, y_duration)

        self.model_dir.mkdir(parents=True, exist_ok=True)
        joblib.dump(
            {
                "water_clf": self._water_clf,
                "light_clf": self._light_clf,
                "fan_clf": self._fan_clf,
                "mister_clf": self._mister_clf,
                "pump_reg": self._pump_reg,
                "version": self.MODEL_VERSION,
            },
            self.model_path,
        )

        return {
            "samples": float(len(X)),
            "water_train_acc": float(self._water_clf.score(X, y_actions[:, 0])),
            "light_train_acc": float(self._light_clf.score(X, y_actions[:, 1])),
            "fan_train_acc": float(self._fan_clf.score(X, y_actions[:, 2])),
            "mister_train_acc": float(self._mister_clf.score(X, y_actions[:, 3])),
        }

    def predict(self, data: CareInput) -> CareDecisionOut:
        """Run AI inference for a given sensor reading and plant growth stage."""
        features = self._extract_features(data).reshape(1, -1)

        water_prob = float(self._water_clf.predict_proba(features)[0][1])  # type: ignore[union-attr]
        light_prob = float(self._light_clf.predict_proba(features)[0][1])  # type: ignore[union-attr]
        fan_prob = float(self._fan_clf.predict_proba(features)[0][1])  # type: ignore[union-attr]
        mister_prob = float(self._mister_clf.predict_proba(features)[0][1])  # type: ignore[union-attr]
        raw_pump_sec = float(self._pump_reg.predict(features)[0])  # type: ignore[union-attr]

        th = data.thresholds
        # Stage-aware guardrails to prevent unsafe actuation
        should_water = (water_prob >= 0.52 and data.soil_moisture < th.soil_moisture_min + 2.0) or (
            data.soil_moisture < th.soil_moisture_min - 5.0
        )
        if data.soil_moisture >= th.soil_moisture_max:
            should_water = False

        should_light = (light_prob >= 0.52 and data.light_intensity < th.light_min) or (
            data.light_intensity < th.light_min * 0.75
        )
        should_fan = (fan_prob >= 0.52 and data.temperature > th.temp_max) or (
            data.temperature > th.temp_max + 2.0 or data.air_humidity > th.air_humidity_max + 8.0
        )
        should_mister = (
            mister_prob >= 0.52
            and data.air_humidity < th.air_humidity_min
            and data.temperature >= th.temp_min
        )

        pump_sec = 0
        if should_water:
            scaled = int(round(max(raw_pump_sec, float(th.default_pump_duration_sec))))
            pump_sec = max(2, min(self.max_pump_duration_sec, scaled))

        confidence = float(
            np.mean(
                [
                    max(water_prob, 1.0 - water_prob),
                    max(light_prob, 1.0 - light_prob),
                    max(fan_prob, 1.0 - fan_prob),
                    max(mister_prob, 1.0 - mister_prob),
                ]
            )
        )

        reasoning = self._build_reasoning(
            data=data,
            should_water=should_water,
            pump_sec=pump_sec,
            should_light=should_light,
            should_fan=should_fan,
            should_mister=should_mister,
        )

        return CareDecisionOut(
            stage_code=th.stage_code,
            should_water=should_water,
            recommended_pump_sec=pump_sec,
            should_turn_on_light=should_light,
            should_turn_on_fan=should_fan,
            should_turn_on_mister=should_mister,
            confidence=round(confidence, 4),
            model_version=self.MODEL_VERSION,
            reasoning=reasoning,
        )

    @staticmethod
    def _extract_features(data: CareInput) -> np.ndarray:
        th = data.thresholds
        soil_deficit = max(0.0, th.soil_moisture_min - data.soil_moisture)
        soil_excess = max(0.0, data.soil_moisture - th.soil_moisture_max)
        temp_excess = max(0.0, data.temperature - th.temp_max)
        temp_deficit = max(0.0, th.temp_min - data.temperature)
        humidity_deficit = max(0.0, th.air_humidity_min - data.air_humidity)
        light_deficit = max(0.0, th.light_min - data.light_intensity) / max(th.light_min, 1.0)
        return np.array(
            [
                soil_deficit,
                soil_excess,
                temp_excess,
                temp_deficit,
                humidity_deficit,
                light_deficit,
                float(th.stage_order),
                data.plant_health_score / 100.0,
            ],
            dtype=np.float32,
        )

    @staticmethod
    def _generate_synthetic_agronomic_dataset(
        n_samples: int = 1600,
    ) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        rng = np.random.default_rng(42)
        soil_deficit = rng.uniform(0.0, 40.0, size=n_samples)
        # Half of samples have adequate or excess soil moisture
        dry_mask = rng.random(n_samples) < 0.45
        soil_deficit = np.where(dry_mask, soil_deficit, 0.0)
        soil_excess = np.where(~dry_mask, rng.uniform(0.0, 20.0, size=n_samples), 0.0)

        temp_excess = np.where(rng.random(n_samples) < 0.35, rng.uniform(0.0, 12.0, size=n_samples), 0.0)
        temp_deficit = np.where(rng.random(n_samples) < 0.2, rng.uniform(0.0, 8.0, size=n_samples), 0.0)
        humidity_deficit = np.where(rng.random(n_samples) < 0.35, rng.uniform(0.0, 30.0, size=n_samples), 0.0)
        light_deficit = np.where(rng.random(n_samples) < 0.4, rng.uniform(0.0, 0.9, size=n_samples), 0.0)
        stage_order = rng.integers(1, 6, size=n_samples).astype(np.float32)
        health_norm = rng.uniform(0.45, 1.0, size=n_samples)

        X = np.column_stack(
            [
                soil_deficit,
                soil_excess,
                temp_excess,
                temp_deficit,
                humidity_deficit,
                light_deficit,
                stage_order,
                health_norm,
            ]
        ).astype(np.float32)

        y_water = (soil_deficit > 1.5).astype(np.int32)
        y_light = (light_deficit > 0.08).astype(np.int32)
        y_fan = (temp_excess > 0.8).astype(np.int32)
        y_mister = ((humidity_deficit > 4.0) & (temp_deficit < 2.0)).astype(np.int32)

        # Stage-dependent watering duration: seedlings get gentler bursts, vegetative/fruiting longer
        stage_factor = 0.7 + 0.15 * stage_order
        y_duration = np.where(
            y_water == 1,
            np.clip(4.0 + soil_deficit * 0.45 * stage_factor + (1.0 - health_norm) * 2.0, 3.0, 25.0),
            0.0,
        ).astype(np.float32)

        y_actions = np.column_stack([y_water, y_light, y_fan, y_mister])
        return X, y_actions, y_duration

    @staticmethod
    def _build_reasoning(
        data: CareInput,
        should_water: bool,
        pump_sec: int,
        should_light: bool,
        should_fan: bool,
        should_mister: bool,
    ) -> str:
        th = data.thresholds
        parts: list[str] = [f"Giai đoạn '{th.stage_code}':"]
        if should_water:
            parts.append(
                f"Độ ẩm đất {data.soil_moisture:.1f}% < ngưỡng tối thiểu {th.soil_moisture_min:.1f}% -> Bật bơm {pump_sec}s."
            )
        else:
            parts.append(
                f"Độ ẩm đất {data.soil_moisture:.1f}% đạt mức an toàn (ngưỡng {th.soil_moisture_min:.1f}-{th.soil_moisture_max:.1f}%)."
            )

        if should_light:
            parts.append(f"Ánh sáng {data.light_intensity:.0f} < {th.light_min:.0f} -> Bật đèn quang hợp.")
        if should_fan:
            parts.append(
                f"Nhiệt độ {data.temperature:.1f}°C / Ẩm KK {data.air_humidity:.1f}% cao -> Bật quạt thông gió."
            )
        if should_mister:
            parts.append(
                f"Độ ẩm không khí {data.air_humidity:.1f}% < {th.air_humidity_min:.1f}% -> Bật phun sương."
            )
        if not (should_water or should_light or should_fan or should_mister):
            parts.append("Môi trường tối ưu, chưa cần kích hoạt thiết bị.")
        return " ".join(parts)
