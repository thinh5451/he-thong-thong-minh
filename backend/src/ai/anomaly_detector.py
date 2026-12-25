"""Sensor fault & environmental anomaly detection for ESP32 telemetry."""

from dataclasses import dataclass
import math
from typing import Sequence


@dataclass(slots=True)
class AnomalyResult:
    is_anomaly: bool
    reason: str | None = None


class SensorAnomalyDetector:
    """Detects hardware sensor faults (DHT11/soil/light) and sudden implausible spikes."""

    # Hardware range limits for DHT11, capacitive soil sensor, and LDR/BH1750 light sensor
    TEMP_MIN, TEMP_MAX = -5.0, 60.0
    AIR_HUM_MIN, AIR_HUM_MAX = 5.0, 100.0
    SOIL_MIN, SOIL_MAX = 0.0, 100.0
    LIGHT_MIN, LIGHT_MAX = 0.0, 150000.0

    def evaluate(
        self,
        soil_moisture: float,
        temperature: float,
        air_humidity: float,
        light_intensity: float,
        recent_readings: Sequence[tuple[float, float, float, float]] | None = None,
    ) -> AnomalyResult:
        """Validate physical sensor limits and compare against recent historical readings."""
        values = [soil_moisture, temperature, air_humidity, light_intensity]
        if any(math.isnan(v) or math.isinf(v) for v in values):
            return AnomalyResult(True, "Giá trị cảm biến chứa NaN/Inf (lỗi đọc phần cứng ESP32).")

        reasons: list[str] = []

        if not (self.SOIL_MIN <= soil_moisture <= self.SOIL_MAX):
            reasons.append(f"Độ ẩm đất ngoài dải hợp lệ ({soil_moisture:.1f}%).")
        if not (self.TEMP_MIN <= temperature <= self.TEMP_MAX):
            reasons.append(f"Nhiệt độ AHT20/DHT bất thường ({temperature:.1f}°C).")
        if not (self.AIR_HUM_MIN <= air_humidity <= self.AIR_HUM_MAX):
            reasons.append(f"Độ ẩm không khí AHT20/DHT ngoài dải ({air_humidity:.1f}%).")
        if not (self.LIGHT_MIN <= light_intensity <= self.LIGHT_MAX):
            reasons.append(f"Cường độ ánh sáng BH1750 ngoài dải ({light_intensity:.1f}).")

        if recent_readings and len(recent_readings) >= 3:
            last_soil, last_temp, last_hum, _ = recent_readings[0]
            if abs(temperature - last_temp) > 12.0:
                reasons.append(
                    f"Nhiệt độ AHT20/DHT biến động đột ngột ({last_temp:.1f}°C -> {temperature:.1f}°C)."
                )
            if abs(air_humidity - last_hum) > 35.0:
                reasons.append(
                    f"Độ ẩm không khí biến động đột ngột ({last_hum:.1f}% -> {air_humidity:.1f}%)."
                )
            if abs(soil_moisture - last_soil) > 45.0:
                reasons.append(
                    f"Độ ẩm đất nhảy vọt bất thường ({last_soil:.1f}% -> {soil_moisture:.1f}%)."
                )

        if reasons:
            return AnomalyResult(True, " ".join(reasons))
        return AnomalyResult(False, None)
