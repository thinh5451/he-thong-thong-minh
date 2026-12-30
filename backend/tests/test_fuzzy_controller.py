"""Unit tests for MamdaniFuzzyController (Cải bẹ xanh)."""

import numpy as np

from src.ai.fuzzy_controller import MamdaniFuzzyController


def test_fuzzy_outputs_within_pwm_bounds() -> None:
    ctrl = MamdaniFuzzyController()
    for temp in (12, 22, 30, 38):
        for soil in (10, 40, 65, 90):
            for light in (10, 50, 90):
                res = ctrl.compute(temp, soil, light)
                assert 0.0 <= res.fan_pwm <= 100.0
                assert 0.0 <= res.pump_1_pwm <= 100.0
                assert 0 <= res.fan_duty_255 <= 255
                assert 0 <= res.pump_1_duty_255 <= 255


def test_fuzzy_hot_dry_bright_triggers_high_pwm() -> None:
    ctrl = MamdaniFuzzyController()
    res = ctrl.compute(temperature=35.0, soil_moisture=20.0, light_intensity=90.0)
    assert res.fan_pwm >= 70.0
    assert res.pump_1_pwm >= 70.0
    assert any(rid == "R1" for rid, _ in res.active_rules)


def test_fuzzy_ideal_conditions_keep_pwm_low() -> None:
    ctrl = MamdaniFuzzyController()
    res = ctrl.compute(temperature=23.0, soil_moisture=65.0, light_intensity=55.0)
    assert res.fan_pwm <= 20.0
    assert res.pump_1_pwm <= 20.0


def test_fuzzy_smooth_transitions_no_abrupt_bang_bang() -> None:
    ctrl = MamdaniFuzzyController()
    temps = np.linspace(15.0, 38.0, 47)
    fan_pwms = [ctrl.compute(t, 45.0, 70.0).fan_pwm for t in temps]
    max_step = max(abs(b - a) for a, b in zip(fan_pwms, fan_pwms[1:]))
    assert max_step < 15.0, f"Fan PWM jumped too abruptly: {max_step}"
    assert fan_pwms[-1] > fan_pwms[0]
