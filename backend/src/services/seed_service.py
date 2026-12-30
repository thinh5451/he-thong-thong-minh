"""Default plant species, growth stages, and demo ESP32 device seeding."""

from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.core.config import get_settings
from src.models.entities import Device, GrowthStage, Plant, PlantSpecies


def seed_initial_data(db: Session) -> None:
    """Populate default plant species, 5 growth stages, a sample plant, and a sample ESP32 device."""
    existing = db.scalar(select(PlantSpecies).where(PlantSpecies.code == "tomato"))
    if existing is not None:
        return

    settings = get_settings()

    tomato = PlantSpecies(
        code="tomato",
        name="Cà chua bi",
        scientific_name="Solanum lycopersicum",
        description="Cây trồng mẫu cho hệ thống giám sát và chăm sóc theo 5 giai đoạn sinh trưởng.",
    )
    db.add(tomato)
    db.flush()

    stages_data = [
        {
            "stage_code": "germination",
            "stage_name": "Nảy mầm",
            "stage_order": 1,
            "min_day": 0,
            "max_day": 7,
            "soil_moisture_min": 70.0,
            "soil_moisture_max": 85.0,
            "temp_min": 22.0,
            "temp_max": 28.0,
            "air_humidity_min": 75.0,
            "air_humidity_max": 90.0,
            "light_min": 150.0,
            "light_max": 450.0,
            "default_pump_duration_sec": 4,
            "care_notes": "Giữ ẩm đất cao, tránh ánh sáng quá gắt và tưới phun nhẹ.",
        },
        {
            "stage_code": "seedling",
            "stage_name": "Cây con",
            "stage_order": 2,
            "min_day": 8,
            "max_day": 21,
            "soil_moisture_min": 65.0,
            "soil_moisture_max": 80.0,
            "temp_min": 20.0,
            "temp_max": 28.0,
            "air_humidity_min": 65.0,
            "air_humidity_max": 80.0,
            "light_min": 300.0,
            "light_max": 700.0,
            "default_pump_duration_sec": 6,
            "care_notes": "Tăng dần cường độ ánh sáng, giữ độ ẩm ổn định cho rễ non.",
        },
        {
            "stage_code": "vegetative",
            "stage_name": "Sinh trưởng thân lá",
            "stage_order": 3,
            "min_day": 22,
            "max_day": 45,
            "soil_moisture_min": 55.0,
            "soil_moisture_max": 75.0,
            "temp_min": 20.0,
            "temp_max": 30.0,
            "air_humidity_min": 60.0,
            "air_humidity_max": 75.0,
            "light_min": 450.0,
            "light_max": 900.0,
            "default_pump_duration_sec": 8,
            "care_notes": "Cần nhiều ánh sáng để quang hợp phát triển thân và lá.",
        },
        {
            "stage_code": "flowering",
            "stage_name": "Ra hoa",
            "stage_order": 4,
            "min_day": 46,
            "max_day": 65,
            "soil_moisture_min": 50.0,
            "soil_moisture_max": 70.0,
            "temp_min": 19.0,
            "temp_max": 28.0,
            "air_humidity_min": 55.0,
            "air_humidity_max": 70.0,
            "light_min": 500.0,
            "light_max": 950.0,
            "default_pump_duration_sec": 8,
            "care_notes": "Tránh độ ẩm không khí quá cao gây rụng hoa; thông gió tốt.",
        },
        {
            "stage_code": "fruiting",
            "stage_name": "Đậu quả / Thu hoạch",
            "stage_order": 5,
            "min_day": 66,
            "max_day": 120,
            "soil_moisture_min": 50.0,
            "soil_moisture_max": 68.0,
            "temp_min": 20.0,
            "temp_max": 29.0,
            "air_humidity_min": 50.0,
            "air_humidity_max": 68.0,
            "light_min": 550.0,
            "light_max": 1000.0,
            "default_pump_duration_sec": 7,
            "care_notes": "Kiểm soát tưới vừa đủ để quả ngọt và không nứt trái.",
        },
    ]

    stage_objs: list[GrowthStage] = []
    for item in stages_data:
        stage = GrowthStage(species_id=tomato.id, **item)
        db.add(stage)
        stage_objs.append(stage)
    db.flush()

    vegetative_stage = next(s for s in stage_objs if s.stage_code == "vegetative")

    sample_plant = Plant(
        name="Cà chua bi #1",
        species_id=tomato.id,
        current_stage_id=vegetative_stage.id,
        planted_at=date.today() - timedelta(days=25),
        care_mode=settings.default_care_mode,
        location="Nhà kính khu A",
        notes="Cây mẫu mặc định kết nối với esp32-node-01",
    )
    db.add(sample_plant)
    db.flush()

    sample_device = Device(
        device_code="esp32-node-01",
        name="ESP32-S3 + AHT20 + BH1750 + OLED + L298N (MH1 - GPIO7)",
        plant_id=sample_plant.id,
        api_key=settings.esp32_default_api_key,
        has_camera=True,
        is_online=False,
    )
    db.add(sample_device)
    db.commit()
