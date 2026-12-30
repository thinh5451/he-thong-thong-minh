"""Mamdani Fuzzy Logic Controller for Smart Plant Care (Cải bẹ xanh).

Điều khiển mượt mà công suất PWM (0-100%) cho:
- Quạt thông gió (`fan`)
- Máy bơm tưới nước (`pump_1`)

Dựa trên 3 biến đầu vào cảm biến:
- Nhiệt độ không khí (`temperature`: 10-45 °C)
- Độ ẩm đất (`soil_moisture`: 0-100 %)
- Cường độ ánh sáng (`light_intensity`: 0-100 %)

Phương pháp suy luận: Mamdani (MIN cho phép AND / hàm cắt, MAX cho phép tổng hợp).
Phương pháp giải mờ: Trọng tâm (Centroid / Center of Gravity).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List, Tuple

import numpy as np


def triangular_mf(x: np.ndarray | float, a: float, b: float, c: float) -> np.ndarray:
    """Hàm liên thuộc hình tam giác (trimf)."""
    x_arr = np.asarray(x, dtype=float)
    y = np.zeros_like(x_arr)
    if b > a:
        rising = (x_arr >= a) & (x_arr <= b)
        y[rising] = (x_arr[rising] - a) / (b - a)
    else:
        y[x_arr == b] = 1.0
    if c > b:
        falling = (x_arr >= b) & (x_arr <= c)
        y[falling] = np.maximum(y[falling], (c - x_arr[falling]) / (c - b))
    else:
        y[x_arr == b] = 1.0
    return np.clip(y, 0.0, 1.0)


def trapezoidal_mf(x: np.ndarray | float, a: float, b: float, c: float, d: float) -> np.ndarray:
    """Hàm liên thuộc hình thang (trapmf)."""
    x_arr = np.asarray(x, dtype=float)
    y = np.zeros_like(x_arr)
    if b > a:
        rising = (x_arr >= a) & (x_arr < b)
        y[rising] = (x_arr[rising] - a) / (b - a)
    plateau = (x_arr >= b) & (x_arr <= c)
    y[plateau] = 1.0
    if d > c:
        falling = (x_arr > c) & (x_arr <= d)
        y[falling] = (d - x_arr[falling]) / (d - c)
    return np.clip(y, 0.0, 1.0)


@dataclass(frozen=True)
class FuzzyRule:
    """Một luật mờ Mamdani dạng IF (Nhiệt độ & Ẩm đất & Ánh sáng) THEN (fan, pump_1)."""

    rule_id: str
    temp: str | None
    soil: str | None
    light: str | None
    fan_out: str
    pump_out: str
    description: str


@dataclass(frozen=True)
class FuzzyControlResult:
    """Kết quả suy luận và giải mờ trọng tâm."""

    temperature: float
    soil_moisture: float
    light_intensity: float
    fan_pwm: float
    pump_1_pwm: float
    fan_duty_255: int
    pump_1_duty_255: int
    active_rules: List[Tuple[str, float]]


class MamdaniFuzzyController:
    """Bộ điều khiển mờ Mamdani tối ưu theo ngưỡng sinh trưởng Cải bẹ xanh.

    Ngưỡng sinh trưởng tham khảo cho Cải bẹ xanh (Brassica juncea):
    - Nhiệt độ lý tưởng: 18–26 °C
    - Độ ẩm đất lý tưởng: 60–75 %
    - Ánh sáng lý tưởng: 45–75 % (tương đối)
    """

    def __init__(self) -> None:
        # Miền giá trị (Universe of Discourse)
        self.temp_universe = np.linspace(10.0, 45.0, 351)
        self.soil_universe = np.linspace(0.0, 100.0, 401)
        self.light_universe = np.linspace(0.0, 100.0, 401)
        self.pwm_universe = np.linspace(0.0, 100.0, 401)

        # Hàm liên thuộc đầu vào
        self.temp_mfs: Dict[str, Tuple[str, tuple[float, ...]]] = {
            "lanh": ("trap", (10, 10, 15, 22)),       # Lạnh (< 22°C)
            "ly_tuong": ("tri", (17, 23, 29)),         # Lý tưởng (17–29°C)
            "nong": ("trap", (24, 31, 45, 45)),        # Nóng (> 24°C)
        }
        self.soil_mfs: Dict[str, Tuple[str, tuple[float, ...]]] = {
            "kho": ("trap", (0, 0, 35, 58)),           # Khô (< 58%)
            "vua": ("tri", (40, 62, 82)),              # Vừa đủ (40–82%)
            "am": ("trap", (68, 85, 100, 100)),        # Ẩm cao (> 68%)
        }
        self.light_mfs: Dict[str, Tuple[str, tuple[float, ...]]] = {
            "yeu": ("trap", (0, 0, 25, 48)),           # Yếu (< 48%)
            "vua": ("tri", (32, 55, 78)),              # Vừa (32–78%)
            "manh": ("trap", (62, 82, 100, 100)),      # Mạnh (> 62%)
        }

        # Hàm liên thuộc đầu ra PWM (0-100%)
        self.fan_mfs: Dict[str, Tuple[str, tuple[float, ...]]] = {
            "tat": ("trap", (0, 0, 10, 25)),           # Tắt / rất nhẹ
            "thap": ("tri", (15, 35, 55)),             # Thấp
            "vua": ("tri", (45, 65, 85)),              # Trung bình
            "cao": ("trap", (70, 88, 100, 100)),       # Cao
        }
        self.pump_mfs: Dict[str, Tuple[str, tuple[float, ...]]] = {
            "tat": ("trap", (0, 0, 8, 22)),            # Không tưới
            "thap": ("tri", (15, 35, 55)),             # Tưới nhẹ
            "vua": ("tri", (45, 65, 85)),              # Tưới vừa
            "cao": ("trap", (72, 90, 100, 100)),       # Tưới mạnh
        }

        # Bảng luật mờ Mamdani (14 luật phủ đầy miền trạng thái Cải bẹ xanh)
        self.rules: List[FuzzyRule] = [
            FuzzyRule("R1", "nong", "kho", "manh", "cao", "cao", "Nóng + Đất khô + Nắng mạnh → Làm mát & tưới mạnh"),
            FuzzyRule("R2", "nong", "kho", "vua", "cao", "cao", "Nóng + Đất khô + Nắng vừa → Quạt cao, bơm cao"),
            FuzzyRule("R3", "nong", "kho", "yeu", "vua", "vua", "Nóng + Đất khô + Ánh sáng yếu → Quạt vừa, bơm vừa"),
            FuzzyRule("R4", "nong", "vua", "manh", "cao", "thap", "Nóng + Đất vừa + Nắng mạnh → Quạt cao, bù ẩm nhẹ"),
            FuzzyRule("R5", "nong", "vua", "vua", "vua", "tat", "Nóng + Đất vừa + Ánh sáng vừa → Quạt vừa, không tưới"),
            FuzzyRule("R6", "nong", "am", None, "vua", "tat", "Nóng + Đất ẩm → Thông gió giảm nhiệt, không tưới"),
            FuzzyRule("R7", "ly_tuong", "kho", "manh", "thap", "cao", "Nhiệt ổn + Đất khô + Nắng mạnh → Quạt nhẹ, tưới mạnh"),
            FuzzyRule("R8", "ly_tuong", "kho", "vua", "thap", "vua", "Nhiệt ổn + Đất khô + Ánh sáng vừa → Quạt nhẹ, tưới vừa"),
            FuzzyRule("R9", "ly_tuong", "kho", "yeu", "tat", "thap", "Nhiệt ổn + Đất khô + Ánh sáng yếu → Tưới nhẹ"),
            FuzzyRule("R10", "ly_tuong", "vua", None, "tat", "tat", "Nhiệt lý tưởng + Đất vừa → Duy trì nghỉ"),
            FuzzyRule("R11", "ly_tuong", "am", None, "thap", "tat", "Nhiệt lý tưởng + Đất ẩm → Thông gió nhẹ tránh úng"),
            FuzzyRule("R12", "lanh", "kho", None, "tat", "thap", "Trời lạnh + Đất khô → Tắt quạt, tưới nhẹ"),
            FuzzyRule("R13", "lanh", "vua", None, "tat", "tat", "Trời lạnh + Đất vừa → Giữ ổn định, không tưới"),
            FuzzyRule("R14", "lanh", "am", None, "tat", "tat", "Trời lạnh + Đất ẩm → Tắt cả quạt và bơm"),
        ]

    @staticmethod
    def _eval_mf(x: np.ndarray | float, spec: Tuple[str, tuple[float, ...]]) -> np.ndarray:
        kind, params = spec
        if kind == "tri":
            return triangular_mf(x, *params)
        return trapezoidal_mf(x, *params)

    def fuzzify(
        self, temperature: float, soil_moisture: float, light_intensity: float
    ) -> Tuple[Dict[str, float], Dict[str, float], Dict[str, float]]:
        """Mờ hóa 3 giá trị cảm biến đầu vào."""
        t = float(np.clip(temperature, self.temp_universe[0], self.temp_universe[-1]))
        s = float(np.clip(soil_moisture, self.soil_universe[0], self.soil_universe[-1]))
        l = float(np.clip(light_intensity, self.light_universe[0], self.light_universe[-1]))

        t_mu = {k: float(self._eval_mf(t, v)) for k, v in self.temp_mfs.items()}
        s_mu = {k: float(self._eval_mf(s, v)) for k, v in self.soil_mfs.items()}
        l_mu = {k: float(self._eval_mf(l, v)) for k, v in self.light_mfs.items()}
        return t_mu, s_mu, l_mu

    @staticmethod
    def defuzzify_centroid(universe: np.ndarray, aggregated_mu: np.ndarray) -> float:
        """Giải mờ bằng phương pháp trọng tâm (Centroid)."""
        area = float(np.trapezoid(aggregated_mu, universe))
        if area <= 1e-9:
            return 0.0
        moment = float(np.trapezoid(universe * aggregated_mu, universe))
        return float(np.clip(moment / area, 0.0, 100.0))

    def compute(
        self, temperature: float, soil_moisture: float, light_intensity: float
    ) -> FuzzyControlResult:
        """Thực hiện toàn bộ chu trình Mamdani: Mờ hóa → Suy luận → Tổng hợp → Giải mờ."""
        t_mu, s_mu, l_mu = self.fuzzify(temperature, soil_moisture, light_intensity)

        fan_agg = np.zeros_like(self.pwm_universe)
        pump_agg = np.zeros_like(self.pwm_universe)
        active_rules: List[Tuple[str, float]] = []

        for rule in self.rules:
            degrees: List[float] = []
            if rule.temp is not None:
                degrees.append(t_mu[rule.temp])
            if rule.soil is not None:
                degrees.append(s_mu[rule.soil])
            if rule.light is not None:
                degrees.append(l_mu[rule.light])

            strength = min(degrees) if degrees else 0.0
            if strength <= 0.0:
                continue

            active_rules.append((rule.rule_id, round(strength, 3)))
            fan_clipped = np.minimum(strength, self._eval_mf(self.pwm_universe, self.fan_mfs[rule.fan_out]))
            pump_clipped = np.minimum(strength, self._eval_mf(self.pwm_universe, self.pump_mfs[rule.pump_out]))

            fan_agg = np.maximum(fan_agg, fan_clipped)
            pump_agg = np.maximum(pump_agg, pump_clipped)

        fan_pwm = round(self.defuzzify_centroid(self.pwm_universe, fan_agg), 2)
        pump_pwm = round(self.defuzzify_centroid(self.pwm_universe, pump_agg), 2)

        return FuzzyControlResult(
            temperature=float(temperature),
            soil_moisture=float(soil_moisture),
            light_intensity=float(light_intensity),
            fan_pwm=fan_pwm,
            pump_1_pwm=pump_pwm,
            fan_duty_255=int(round(fan_pwm * 2.55)),
            pump_1_duty_255=int(round(pump_pwm * 2.55)),
            active_rules=active_rules,
        )
