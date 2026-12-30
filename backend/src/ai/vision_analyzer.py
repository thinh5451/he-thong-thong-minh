"""Computer vision AI module for plant growth stage & leaf health analysis from camera frames."""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional

import numpy as np
from PIL import Image

try:
    import cv2  # type: ignore
except ImportError:  # pragma: no cover
    cv2 = None

try:
    import onnxruntime as ort  # type: ignore
except ImportError:  # pragma: no cover
    ort = None

try:
    from ultralytics import YOLO  # type: ignore
except ImportError:  # pragma: no cover
    YOLO = None


STAGE_LABELS = ("germination", "seedling", "vegetative", "flowering", "fruiting")

STAGE_YOLO_TO_CANONICAL: dict[str, str] = {
    "nay_mam": "germination",
    "cay_con": "seedling",
    "phat_trien": "vegetative",
    "thu_hoach": "fruiting",
    "germination": "germination",
    "seedling": "seedling",
    "vegetative": "vegetative",
    "flowering": "flowering",
    "fruiting": "fruiting",
}
STAGE_RAW_LABELS_VI: dict[str, str] = {
    "nay_mam": "Nảy mầm",
    "cay_con": "Cây con",
    "phat_trien": "Phát triển thân lá",
    "thu_hoach": "Thu hoạch",
}
HEALTHY_YOLO_LABELS: set[str] = {"healthy", "la_khoe"}
HEALTH_YOLO_LABELS_VI: dict[str, str] = {
    "la_khoe": "Lá khỏe",
    "benh_dom_la": "Bệnh đốm lá",
    "benh_thoi_la": "Bệnh thối lá",
    "la_sau_hai": "Lá sâu hại",
    "healthy": "Lá khỏe",
}


@dataclass(slots=True)
class VisionMetrics:
    predicted_stage: str
    stage_confidence: float
    health_status: str
    health_score: float
    green_ratio: float
    yellow_ratio: float
    brown_ratio: float
    canopy_coverage: float
    backend_engine: str
    ai_summary: str
    stage_detections: list[str] = field(default_factory=list)
    health_detections: list[str] = field(default_factory=list)


class PlantVisionAnalyzer:
    """Analyzes plant camera frames for growth stage (giai_doan.pt / HSV) and leaf health (suc_khoe.pt / HSV)."""

    def __init__(
        self,
        onnx_model_path: Optional[str] = None,
        yolo_model_path: Optional[str] = None,
        stage_yolo_model_path: Optional[str] = None,
        health_yolo_model_path: Optional[str] = None,
        yolo_conf: float = 0.30,
    ) -> None:
        self.onnx_model_path = onnx_model_path
        resolved_health_path = health_yolo_model_path or yolo_model_path
        self.yolo_model_path = resolved_health_path
        self.stage_yolo_model_path = stage_yolo_model_path
        self.health_yolo_model_path = resolved_health_path
        self.yolo_conf = yolo_conf

        self._onnx_session = None
        self._stage_yolo_model = None
        self._health_yolo_model = None

        if onnx_model_path and ort is not None and Path(onnx_model_path).exists():
            self._onnx_session = ort.InferenceSession(
                onnx_model_path, providers=["CPUExecutionProvider"]
            )
        if stage_yolo_model_path and YOLO is not None and Path(stage_yolo_model_path).exists():
            self._stage_yolo_model = YOLO(stage_yolo_model_path)
        if resolved_health_path and YOLO is not None and Path(resolved_health_path).exists():
            self._health_yolo_model = YOLO(resolved_health_path)

    @property
    def loaded_models(self) -> list[str]:
        names: list[str] = []
        if self._stage_yolo_model is not None and self.stage_yolo_model_path:
            names.append(Path(self.stage_yolo_model_path).name)
        if self._health_yolo_model is not None and self.health_yolo_model_path:
            names.append(Path(self.health_yolo_model_path).name)
        if self._onnx_session is not None and self.onnx_model_path:
            names.append(Path(self.onnx_model_path).name)
        return names

    def analyze_image(
        self,
        image_path: str | Path,
        plant_age_days: Optional[int] = None,
    ) -> VisionMetrics:
        """Analyze a plant image file and return stage & health predictions."""
        path = Path(image_path)
        if not path.exists():
            raise FileNotFoundError(f"Image file not found: {path}")

        rgb = self._load_resized_rgb(path, size=(256, 256))
        return self._analyze_rgb_array(
            rgb=rgb,
            yolo_source=str(path),
            plant_age_days=plant_age_days,
        )

    def analyze_bgr_frame(
        self,
        frame_bgr: np.ndarray,
        plant_age_days: Optional[int] = None,
    ) -> tuple[VisionMetrics, list[tuple[int, int, int, int, str, float]]]:
        """Analyze an in-memory OpenCV BGR frame and return VisionMetrics + YOLO boxes."""
        if cv2 is not None:
            rgb_full = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2RGB)
            rgb = cv2.resize(rgb_full, (256, 256), interpolation=cv2.INTER_LINEAR)
        else:  # pragma: no cover
            rgb = np.asarray(
                Image.fromarray(frame_bgr[:, :, ::-1], mode="RGB").resize(
                    (256, 256), Image.Resampling.BILINEAR
                ),
                dtype=np.uint8,
            )

        boxes_out: list[tuple[int, int, int, int, str, float]] = []
        metrics = self._analyze_rgb_array(
            rgb=rgb,
            yolo_source=frame_bgr,
            plant_age_days=plant_age_days,
            boxes_out=boxes_out,
        )
        return metrics, boxes_out

    def annotate_bgr_frame(
        self,
        frame_bgr: np.ndarray,
        metrics: VisionMetrics,
        boxes: list[tuple[int, int, int, int, str, float]],
    ) -> np.ndarray:
        """Draw AI bounding boxes and live stage/health HUD onto a BGR frame."""
        if cv2 is None:  # pragma: no cover
            return frame_bgr
        canvas = frame_bgr.copy()
        for x1, y1, x2, y2, label, conf in boxes:
            lower_lbl = label.lower()
            if lower_lbl.startswith("gd:"):
                color = (255, 200, 40)
            elif lower_lbl in HEALTHY_YOLO_LABELS:
                color = (46, 204, 113)
            else:
                color = (40, 80, 240)
            cv2.rectangle(canvas, (x1, y1), (x2, y2), color, 2)
            tag = f"{label} {conf * 100:.0f}%"
            cv2.putText(
                canvas,
                tag,
                (x1, max(18, y1 - 6)),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.55,
                color,
                2,
                cv2.LINE_AA,
            )

        h, w = canvas.shape[:2]
        overlay = canvas.copy()
        bar_h = 62
        cv2.rectangle(overlay, (0, 0), (w, bar_h), (15, 20, 30), -1)
        cv2.addWeighted(overlay, 0.74, canvas, 0.26, 0, canvas)
        hud_color = (80, 230, 140) if metrics.health_status == "healthy" else (0, 190, 255)
        if metrics.health_status == "disease_risk":
            hud_color = (60, 70, 245)

        stage_label = (
            metrics.stage_detections[0]
            if metrics.stage_detections
            else f"{metrics.predicted_stage} ({metrics.stage_confidence * 100:.0f}%)"
        )
        health_label = (
            metrics.health_detections[0]
            if metrics.health_detections
            else f"{metrics.health_status} ({metrics.health_score:.0f}/100)"
        )
        line1 = f"Giai doan: {stage_label}  |  La: {health_label}"
        line2 = (
            f"Trang thai: {metrics.health_status} {metrics.health_score:.0f}/100  |  "
            f"AI: {', '.join(self.loaded_models) if self.loaded_models else 'HSV'}"
        )
        cv2.putText(
            canvas,
            line1,
            (10, 24),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.55,
            hud_color,
            2,
            cv2.LINE_AA,
        )
        cv2.putText(
            canvas,
            line2,
            (10, 48),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.46,
            (220, 230, 240),
            1,
            cv2.LINE_AA,
        )
        return canvas

    def _analyze_rgb_array(
        self,
        rgb: np.ndarray,
        yolo_source: str | np.ndarray,
        plant_age_days: Optional[int] = None,
        boxes_out: Optional[list[tuple[int, int, int, int, str, float]]] = None,
    ) -> VisionMetrics:
        hsv = self._rgb_to_hsv(rgb)

        h = hsv[:, :, 0]  # 0..179 (OpenCV scale)
        s = hsv[:, :, 1]  # 0..255
        v = hsv[:, :, 2]  # 0..255

        # Color masks for vegetation analysis (HSV in OpenCV scale: H 0..179, S 0..255, V 0..255)
        green_mask = (h >= 32) & (h <= 90) & (s >= 40) & (v >= 35)
        yellow_mask = (h >= 18) & (h < 32) & (s >= 55) & (v >= 60)
        foliage_core = green_mask | yellow_mask

        # Restrict brown-spot detection to bright-enough pixels inside/adjacent to foliage
        # so dark soil/pot background is not misclassified as diseased brown leaves.
        canopy_region = self._dilate_mask(foliage_core, radius=6)
        raw_brown_mask = (h >= 5) & (h < 18) & (s >= 40) & (v >= 55) & (v <= 185)
        brown_mask = raw_brown_mask & canopy_region

        blossom_or_fruit_mask = (
            ((h < 10) | (h >= 165)) & (s >= 90) & (v >= 80)
        ) | ((h >= 20) & (h <= 30) & (s >= 140) & (v >= 160))

        total_pixels = float(rgb.shape[0] * rgb.shape[1])
        plant_mask = foliage_core | brown_mask
        plant_pixels = float(np.count_nonzero(plant_mask))

        canopy_coverage = plant_pixels / total_pixels
        denom = max(plant_pixels, 1.0)
        green_ratio = float(np.count_nonzero(green_mask)) / denom
        yellow_ratio = float(np.count_nonzero(yellow_mask)) / denom
        brown_ratio = float(np.count_nonzero(brown_mask)) / denom
        warm_accent_ratio = float(np.count_nonzero(blossom_or_fruit_mask)) / total_pixels

        edge_density = self._compute_edge_density(rgb)

        if self._onnx_session is not None:
            predicted_stage, stage_confidence = self._predict_stage_onnx(rgb)
            engine = "onnx+cv_hsv"
        else:
            predicted_stage, stage_confidence = self._predict_stage_heuristic(
                canopy_coverage=canopy_coverage,
                green_ratio=green_ratio,
                warm_accent_ratio=warm_accent_ratio,
                edge_density=edge_density,
                plant_age_days=plant_age_days,
            )
            engine = "opencv_hsv_canopy" if cv2 is not None else "pillow_hsv_canopy"

        stage_detections: list[str] = []
        if self._stage_yolo_model is not None:
            yolo_stage, yolo_stage_conf, stage_detections = self._run_yolo_stage_check(
                yolo_source, boxes_out=boxes_out
            )
            if yolo_stage is not None:
                predicted_stage = yolo_stage
                stage_confidence = yolo_stage_conf
                engine = f"{engine}+yolo_giai_doan"

        health_status, health_score = self._evaluate_health(
            canopy_coverage=canopy_coverage,
            green_ratio=green_ratio,
            yellow_ratio=yellow_ratio,
            brown_ratio=brown_ratio,
        )

        health_detections: list[str] = []
        if self._health_yolo_model is not None:
            yolo_status, yolo_score, health_detections = self._run_yolo_disease_check(
                yolo_source, boxes_out=boxes_out
            )
            if yolo_status is not None:
                health_status = yolo_status
                health_score = min(health_score, yolo_score) if yolo_status != "healthy" else max(health_score, yolo_score)
                engine = f"{engine}+yolo_suc_khoe"

        ai_summary = self._build_summary(
            predicted_stage=predicted_stage,
            stage_confidence=stage_confidence,
            health_status=health_status,
            health_score=health_score,
            canopy_coverage=canopy_coverage,
            yellow_ratio=yellow_ratio,
            brown_ratio=brown_ratio,
            stage_detections=stage_detections,
            health_detections=health_detections,
            stage_model_name=Path(self.stage_yolo_model_path).name if self.stage_yolo_model_path else None,
            health_model_name=Path(self.health_yolo_model_path).name if self.health_yolo_model_path else None,
        )

        return VisionMetrics(
            predicted_stage=predicted_stage,
            stage_confidence=round(stage_confidence, 4),
            health_status=health_status,
            health_score=round(health_score, 2),
            green_ratio=round(green_ratio, 4),
            yellow_ratio=round(yellow_ratio, 4),
            brown_ratio=round(brown_ratio, 4),
            canopy_coverage=round(canopy_coverage, 4),
            backend_engine=engine,
            ai_summary=ai_summary,
            stage_detections=stage_detections,
            health_detections=health_detections,
        )

    @staticmethod
    def _load_resized_rgb(path: Path, size: tuple[int, int]) -> np.ndarray:
        with Image.open(path) as img:
            img_rgb = img.convert("RGB").resize(size, Image.Resampling.BILINEAR)
            return np.asarray(img_rgb, dtype=np.uint8)

    @staticmethod
    def _rgb_to_hsv(rgb: np.ndarray) -> np.ndarray:
        if cv2 is not None:
            return cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)
        # Pure-NumPy fallback matching OpenCV HSV ranges (H: 0..179, S: 0..255, V: 0..255)
        pil_hsv = Image.fromarray(rgb, mode="RGB").convert("HSV")
        arr = np.asarray(pil_hsv, dtype=np.uint8).copy()
        arr[:, :, 0] = (arr[:, :, 0].astype(np.float32) * (179.0 / 255.0)).astype(np.uint8)
        return arr

    @staticmethod
    def _dilate_mask(mask: np.ndarray, radius: int = 6) -> np.ndarray:
        if cv2 is not None:
            k = radius * 2 + 1
            kernel = np.ones((k, k), dtype=np.uint8)
            return cv2.dilate(mask.astype(np.uint8), kernel, iterations=1).astype(bool)
        # Pure-NumPy box dilation fallback
        out = mask.copy()
        for dy in range(-radius, radius + 1):
            for dx in range(-radius, radius + 1):
                shifted = np.roll(np.roll(mask, dy, axis=0), dx, axis=1)
                out |= shifted
        return out

    @staticmethod
    def _compute_edge_density(rgb: np.ndarray) -> float:
        gray = np.mean(rgb.astype(np.float32), axis=2)
        if cv2 is not None:
            edges = cv2.Canny(gray.astype(np.uint8), 60, 150)
            return float(np.count_nonzero(edges)) / float(edges.size)
        gx = np.abs(np.diff(gray, axis=1))
        gy = np.abs(np.diff(gray, axis=0))
        return float((np.mean(gx > 20) + np.mean(gy > 20)) * 0.5)

    def _predict_stage_onnx(self, rgb: np.ndarray) -> tuple[str, float]:
        input_name = self._onnx_session.get_inputs()[0].name
        tensor = rgb.astype(np.float32) / 255.0
        tensor = np.transpose(tensor, (2, 0, 1))[None, ...]
        logits = self._onnx_session.run(None, {input_name: tensor})[0][0]
        exp_logits = np.exp(logits - np.max(logits))
        probs = exp_logits / np.sum(exp_logits)
        idx = int(np.argmax(probs))
        label = STAGE_LABELS[idx] if idx < len(STAGE_LABELS) else "vegetative"
        return label, float(probs[idx])

    @staticmethod
    def _predict_stage_heuristic(
        canopy_coverage: float,
        green_ratio: float,
        warm_accent_ratio: float,
        edge_density: float,
        plant_age_days: Optional[int],
    ) -> tuple[str, float]:
        scores = {stage: 0.1 for stage in STAGE_LABELS}

        if canopy_coverage < 0.04:
            scores["germination"] += 0.65
        elif canopy_coverage < 0.18:
            scores["seedling"] += 0.60
        elif canopy_coverage < 0.55:
            scores["vegetative"] += 0.58 + min(green_ratio * 0.2, 0.18)
        else:
            scores["vegetative"] += 0.35

        if warm_accent_ratio >= 0.015 and canopy_coverage >= 0.20:
            if warm_accent_ratio >= 0.05:
                scores["fruiting"] += 0.68
            else:
                scores["flowering"] += 0.62

        if edge_density > 0.12 and canopy_coverage >= 0.30:
            scores["vegetative"] += 0.12
            scores["flowering"] += 0.08

        # Fuse botanical age prior if planted_at is known
        if plant_age_days is not None:
            if plant_age_days <= 7:
                scores["germination"] += 0.35
            elif plant_age_days <= 20:
                scores["seedling"] += 0.35
            elif plant_age_days <= 45:
                scores["vegetative"] += 0.35
            elif plant_age_days <= 65:
                scores["flowering"] += 0.35
            else:
                scores["fruiting"] += 0.35

        total = sum(scores.values())
        best_stage = max(scores, key=scores.get)  # type: ignore[arg-type]
        confidence = min(0.96, max(0.35, scores[best_stage] / total * 1.45))
        return best_stage, confidence

    @staticmethod
    def _evaluate_health(
        canopy_coverage: float,
        green_ratio: float,
        yellow_ratio: float,
        brown_ratio: float,
    ) -> tuple[str, float]:
        if canopy_coverage < 0.015:
            return "no_plant_detected", 50.0

        penalty = yellow_ratio * 95.0 + brown_ratio * 135.0
        bonus = min(green_ratio * 20.0, 15.0)
        score = max(5.0, min(100.0, 88.0 - penalty + bonus))

        if brown_ratio >= 0.18:
            return "disease_risk", score
        if yellow_ratio >= 0.25:
            return "nutrient_deficiency", score
        if yellow_ratio + brown_ratio >= 0.15:
            return "mild_stress", score
        return "healthy", score

    def _run_yolo_stage_check(
        self,
        source: str | Path | np.ndarray,
        boxes_out: Optional[list[tuple[int, int, int, int, str, float]]] = None,
    ) -> tuple[Optional[str], float, list[str]]:
        """Run YOLO11 growth stage detector (giai_doan.pt) if loaded."""
        src = str(source) if isinstance(source, Path) else source
        results = self._stage_yolo_model.predict(source=src, conf=self.yolo_conf, verbose=False)
        if not results:
            return None, 0.0, []
        boxes = results[0].boxes
        if boxes is None or len(boxes) == 0:
            return None, 0.0, []

        names = results[0].names or {}
        detections: list[str] = []
        best_stage: Optional[str] = None
        best_conf = 0.0
        xyxy_list = boxes.xyxy.tolist() if hasattr(boxes, "xyxy") else []
        for idx_box, (cls_id, conf) in enumerate(zip(boxes.cls.tolist(), boxes.conf.tolist())):
            raw_label = str(names.get(int(cls_id), cls_id))
            conf_f = float(conf)
            canonical = STAGE_YOLO_TO_CANONICAL.get(raw_label.lower(), raw_label.lower())
            detections.append(f"{raw_label} ({conf_f * 100:.0f}%)")
            if boxes_out is not None and idx_box < len(xyxy_list):
                x1, y1, x2, y2 = [int(v) for v in xyxy_list[idx_box]]
                boxes_out.append((x1, y1, x2, y2, f"GD:{raw_label}", conf_f))
            if canonical in STAGE_LABELS and conf_f > best_conf:
                best_conf = conf_f
                best_stage = canonical

        return best_stage, best_conf, detections

    def _run_yolo_disease_check(
        self,
        source: str | Path | np.ndarray,
        boxes_out: Optional[list[tuple[int, int, int, int, str, float]]] = None,
    ) -> tuple[Optional[str], float, list[str]]:
        """Run YOLO11 leaf health & disease detector/classifier if loaded."""
        src = str(source) if isinstance(source, Path) else source
        results = self._health_yolo_model.predict(source=src, conf=self.yolo_conf, verbose=False)
        if not results:
            return None, 85.0, []

        names = results[0].names or {}
        probs = getattr(results[0], "probs", None)
        if probs is not None:
            top1_idx = int(probs.top1)
            conf_f = float(probs.top1conf)
            label = str(names.get(top1_idx, top1_idx))
            detections = [f"{label} ({conf_f * 100:.0f}%)"]
            if conf_f < self.yolo_conf:
                return None, 85.0, detections
            if label.lower() in HEALTHY_YOLO_LABELS:
                return "healthy", min(98.0, 82.0 + conf_f * 16.0), detections
            if conf_f >= 0.40:
                return "disease_risk", max(15.0, 90.0 - conf_f * 65.0), detections
            return "mild_stress", max(40.0, 85.0 - conf_f * 40.0), detections

        boxes = results[0].boxes
        if boxes is None or len(boxes) == 0:
            return None, 85.0, []

        detections = []
        disease_conf = 0.0
        healthy_conf = 0.0
        xyxy_list = boxes.xyxy.tolist() if hasattr(boxes, "xyxy") else []
        for idx_box, (cls_id, conf) in enumerate(zip(boxes.cls.tolist(), boxes.conf.tolist())):
            label = str(names.get(int(cls_id), cls_id))
            conf_f = float(conf)
            detections.append(f"{label} ({conf_f * 100:.0f}%)")
            if boxes_out is not None and idx_box < len(xyxy_list):
                x1, y1, x2, y2 = [int(v) for v in xyxy_list[idx_box]]
                boxes_out.append((x1, y1, x2, y2, label, conf_f))
            if label.lower() in HEALTHY_YOLO_LABELS:
                healthy_conf = max(healthy_conf, conf_f)
            else:
                disease_conf = max(disease_conf, conf_f)

        if disease_conf >= 0.40:
            return "disease_risk", max(15.0, 90.0 - disease_conf * 65.0), detections
        if disease_conf > 0.0:
            return "mild_stress", max(40.0, 85.0 - disease_conf * 40.0), detections
        if healthy_conf > 0.0:
            return "healthy", min(98.0, 82.0 + healthy_conf * 16.0), detections
        return None, 85.0, detections

    @staticmethod
    def _build_summary(
        predicted_stage: str,
        stage_confidence: float,
        health_status: str,
        health_score: float,
        canopy_coverage: float,
        yellow_ratio: float,
        brown_ratio: float,
        stage_detections: Optional[list[str]] = None,
        health_detections: Optional[list[str]] = None,
        stage_model_name: Optional[str] = None,
        health_model_name: Optional[str] = None,
    ) -> str:
        stage_vi = {
            "germination": "Nảy mầm",
            "seedling": "Cây con",
            "vegetative": "Sinh trưởng thân lá",
            "flowering": "Ra hoa",
            "fruiting": "Đậu quả / Thu hoạch",
        }.get(predicted_stage, predicted_stage)

        health_vi = {
            "healthy": "Khỏe mạnh",
            "mild_stress": "Có dấu hiệu stress nhẹ",
            "nutrient_deficiency": "Lá vàng - nghi thiếu dinh dưỡng/nước",
            "disease_risk": "Có dấu hiệu bệnh lá / sâu hại",
            "no_plant_detected": "Chưa phát hiện tán cây rõ ràng trong khung hình",
        }.get(health_status, health_status)

        notes: list[str] = []
        if stage_detections:
            s_name = stage_model_name or "growth_stages_yolo11n.pt"
            notes.append(f"Giai đoạn ({s_name}): {', '.join(stage_detections)}")
        if health_detections:
            h_name = health_model_name or "leaf_health_yolo11n_cls.pt"
            notes.append(f"Sức khỏe lá ({h_name}): {', '.join(health_detections)}")
        yolo_note = f" {' | '.join(notes)}." if notes else ""
        return (
            f"Giai đoạn dự đoán: {stage_vi} (tin cậy {stage_confidence * 100:.0f}%). "
            f"Tình trạng lá: {health_vi} (điểm {health_score:.0f}/100, "
            f"độ phủ tán {canopy_coverage * 100:.1f}%, vàng {yellow_ratio * 100:.1f}%, nâu {brown_ratio * 100:.1f}%)."
            f"{yolo_note}"
        )
