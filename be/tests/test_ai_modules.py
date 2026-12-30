"""Unit tests for AI anomaly detection, vision analyzer, and stage-aware care predictor."""

from pathlib import Path
from PIL import Image, ImageDraw

from src.ai.anomaly_detector import SensorAnomalyDetector
from src.ai.care_predictor import CareInput, StageAwareCarePredictor, StageThresholds
from src.ai.vision_analyzer import PlantVisionAnalyzer


def test_anomaly_detector_flags_invalid_dht11_and_spikes():
    detector = SensorAnomalyDetector()

    ok = detector.evaluate(soil_moisture=62.0, temperature=26.5, air_humidity=70.0, light_intensity=500.0)
    assert not ok.is_anomaly

    bad_dht = detector.evaluate(soil_moisture=62.0, temperature=95.0, air_humidity=70.0, light_intensity=500.0)
    assert bad_dht.is_anomaly
    assert "AHT20/DHT" in (bad_dht.reason or "")

    recent = [(60.0, 26.0, 70.0, 500.0)] * 3
    spike = detector.evaluate(
        soil_moisture=60.0,
        temperature=45.0,
        air_humidity=70.0,
        light_intensity=500.0,
        recent_readings=recent,
    )
    assert spike.is_anomaly


def test_care_predictor_adapts_by_growth_stage(tmp_path: Path):
    predictor = StageAwareCarePredictor(model_dir=tmp_path / "models", max_pump_duration_sec=30)

    seedling_thresholds = StageThresholds(
        stage_code="seedling",
        stage_order=2,
        soil_moisture_min=65.0,
        soil_moisture_max=80.0,
        temp_min=20.0,
        temp_max=28.0,
        air_humidity_min=65.0,
        air_humidity_max=80.0,
        light_min=300.0,
        light_max=700.0,
        default_pump_duration_sec=6,
    )
    fruiting_thresholds = StageThresholds(
        stage_code="fruiting",
        stage_order=5,
        soil_moisture_min=50.0,
        soil_moisture_max=68.0,
        temp_min=20.0,
        temp_max=29.0,
        air_humidity_min=50.0,
        air_humidity_max=68.0,
        light_min=550.0,
        light_max=1000.0,
        default_pump_duration_sec=7,
    )

    # At 56% soil moisture: seedling needs watering (<65%), fruiting is already optimal (50-68%)
    seedling_decision = predictor.predict(
        CareInput(
            soil_moisture=56.0,
            temperature=25.0,
            air_humidity=72.0,
            light_intensity=500.0,
            thresholds=seedling_thresholds,
        )
    )
    fruiting_decision = predictor.predict(
        CareInput(
            soil_moisture=56.0,
            temperature=25.0,
            air_humidity=62.0,
            light_intensity=650.0,
            thresholds=fruiting_thresholds,
        )
    )

    assert seedling_decision.should_water is True
    assert seedling_decision.recommended_pump_sec >= 6
    assert fruiting_decision.should_water is False


def test_vision_analyzer_healthy_green_vs_yellow_leaf(tmp_path: Path):
    analyzer = PlantVisionAnalyzer()

    healthy_img = tmp_path / "healthy.jpg"
    img1 = Image.new("RGB", (256, 256), (40, 30, 20))
    draw1 = ImageDraw.Draw(img1)
    draw1.ellipse((48, 48, 208, 208), fill=(35, 165, 55))
    img1.save(healthy_img)

    res_healthy = analyzer.analyze_image(healthy_img, plant_age_days=30)
    assert res_healthy.health_status == "healthy"
    assert res_healthy.green_ratio > 0.7
    assert res_healthy.predicted_stage == "vegetative"

    stressed_img = tmp_path / "yellow_brown.jpg"
    img2 = Image.new("RGB", (256, 256), (40, 30, 20))
    draw2 = ImageDraw.Draw(img2)
    draw2.ellipse((48, 48, 208, 208), fill=(215, 195, 40))
    img2.save(stressed_img)

    res_stressed = analyzer.analyze_image(stressed_img, plant_age_days=30)
    assert res_stressed.yellow_ratio > 0.5
    assert res_stressed.health_status != "healthy"
    assert res_stressed.health_score < res_healthy.health_score


def test_vision_analyzer_dual_yolo_stage_and_health_mapping():
    import numpy as np

    class _FakeTensor:
        def __init__(self, values):
            self._values = values

        def tolist(self):
            return self._values

    class _FakeBoxes:
        def __init__(self, cls_ids, confs, xyxys):
            self.cls = _FakeTensor(cls_ids)
            self.conf = _FakeTensor(confs)
            self.xyxy = _FakeTensor(xyxys)

        def __len__(self):
            return len(self.cls._values)

    class _FakeResult:
        def __init__(self, names, cls_ids, confs, xyxys):
            self.names = names
            self.boxes = _FakeBoxes(cls_ids, confs, xyxys)

    class _FakeYOLO:
        def __init__(self, names, cls_ids, confs, xyxys):
            self._names = names
            self._cls_ids = cls_ids
            self._confs = confs
            self._xyxys = xyxys

        def predict(self, source, conf=0.30, verbose=False):
            return [_FakeResult(self._names, self._cls_ids, self._confs, self._xyxys)]

    analyzer = PlantVisionAnalyzer()
    analyzer._stage_yolo_model = _FakeYOLO(
        {0: "nay_mam", 1: "cay_con", 2: "phat_trien", 3: "thu_hoach"},
        [3],
        [0.91],
        [[20, 20, 200, 200]],
    )
    analyzer._health_yolo_model = _FakeYOLO(
        {0: "la_khoe", 1: "benh_dom_la", 2: "benh_thoi_la", 3: "la_sau_hai"},
        [1],
        [0.82],
        [[40, 40, 120, 120]],
    )

    frame = np.full((240, 320, 3), (20, 30, 40), dtype=np.uint8)
    frame[40:200, 60:260] = (55, 175, 35)
    metrics, boxes = analyzer.analyze_bgr_frame(frame)

    assert metrics.predicted_stage == "fruiting"  # thu_hoach -> fruiting
    assert metrics.stage_confidence == 0.91
    assert metrics.health_status == "disease_risk"  # benh_dom_la (82%) -> disease_risk
    assert "yolo_giai_doan" in metrics.backend_engine
    assert "yolo_suc_khoe" in metrics.backend_engine
    assert any("thu_hoach" in d for d in metrics.stage_detections)
    assert any("benh_dom_la" in d for d in metrics.health_detections)
    assert len(boxes) == 2

    annotated = analyzer.annotate_bgr_frame(frame, metrics, boxes)
    assert annotated.shape == frame.shape
