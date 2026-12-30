-- ============================================================================
-- MySQL Schema: Hệ Thống Chăm Sóc Cây Theo Giai Đoạn Sinh Trưởng (Smart Plant Care)
-- Engine: InnoDB | Charset: utf8mb4
-- ============================================================================

CREATE DATABASE IF NOT EXISTS `smart_plant_care`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `smart_plant_care`;

-- 1. Danh mục loài cây
CREATE TABLE IF NOT EXISTS `plant_species` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `code` VARCHAR(64) NOT NULL UNIQUE,
  `name` VARCHAR(120) NOT NULL,
  `scientific_name` VARCHAR(150) NULL,
  `description` TEXT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Các giai đoạn sinh trưởng & ngưỡng môi trường chuẩn theo loài cây
CREATE TABLE IF NOT EXISTS `growth_stages` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `species_id` INT NOT NULL,
  `stage_code` VARCHAR(50) NOT NULL COMMENT 'germination, seedling, vegetative, flowering, fruiting',
  `stage_name` VARCHAR(120) NOT NULL,
  `stage_order` INT NOT NULL DEFAULT 1,
  `min_day` INT NOT NULL DEFAULT 0,
  `max_day` INT NULL,
  -- Ngưỡng độ ẩm đất (%)
  `soil_moisture_min` FLOAT NOT NULL,
  `soil_moisture_max` FLOAT NOT NULL,
  -- Ngưỡng nhiệt độ không khí DHT11 (°C)
  `temp_min` FLOAT NOT NULL,
  `temp_max` FLOAT NOT NULL,
  -- Ngưỡng độ ẩm không khí DHT11 (%)
  `air_humidity_min` FLOAT NOT NULL,
  `air_humidity_max` FLOAT NOT NULL,
  -- Ngưỡng ánh sáng (lux hoặc % quy đổi)
  `light_min` FLOAT NOT NULL,
  `light_max` FLOAT NOT NULL,
  `default_pump_duration_sec` INT NOT NULL DEFAULT 8,
  `care_notes` TEXT NULL,
  UNIQUE KEY `uq_species_stage` (`species_id`, `stage_code`),
  CONSTRAINT `fk_stage_species` FOREIGN KEY (`species_id`) REFERENCES `plant_species` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Cây trồng cụ thể đang theo dõi
CREATE TABLE IF NOT EXISTS `plants` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `name` VARCHAR(120) NOT NULL,
  `species_id` INT NOT NULL,
  `current_stage_id` INT NULL,
  `planted_at` DATE NOT NULL,
  `care_mode` ENUM('auto_ai', 'manual', 'schedule') NOT NULL DEFAULT 'auto_ai',
  `location` VARCHAR(120) NULL,
  `notes` TEXT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT `fk_plant_species` FOREIGN KEY (`species_id`) REFERENCES `plant_species` (`id`),
  CONSTRAINT `fk_plant_stage` FOREIGN KEY (`current_stage_id`) REFERENCES `growth_stages` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Thiết bị ESP32 / ESP32-CAM kết nối qua mạng
CREATE TABLE IF NOT EXISTS `devices` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `device_code` VARCHAR(64) NOT NULL UNIQUE COMMENT 'VD: esp32-node-01',
  `name` VARCHAR(120) NOT NULL,
  `plant_id` INT NULL,
  `api_key` VARCHAR(128) NOT NULL,
  `ip_address` VARCHAR(45) NULL,
  `firmware_version` VARCHAR(40) NULL,
  `has_camera` TINYINT(1) NOT NULL DEFAULT 1,
  `is_online` TINYINT(1) NOT NULL DEFAULT 0,
  `last_seen_at` DATETIME NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_device_plant` FOREIGN KEY (`plant_id`) REFERENCES `plants` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Dữ liệu cảm biến môi trường từ ESP32
CREATE TABLE IF NOT EXISTS `sensor_readings` (
  `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
  `device_id` INT NOT NULL,
  `plant_id` INT NULL,
  `soil_moisture` FLOAT NOT NULL COMMENT 'Độ ẩm đất (%) 0-100',
  `temperature` FLOAT NOT NULL COMMENT 'Nhiệt độ DHT11 (°C)',
  `air_humidity` FLOAT NOT NULL COMMENT 'Độ ẩm không khí DHT11 (%)',
  `light_intensity` FLOAT NOT NULL COMMENT 'Cường độ ánh sáng (lux hoặc %)',
  `soil_raw_adc` INT NULL,
  `light_raw_adc` INT NULL,
  `is_anomaly` TINYINT(1) NOT NULL DEFAULT 0,
  `anomaly_reason` VARCHAR(255) NULL,
  `recorded_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_sensor_device_time` (`device_id`, `recorded_at`),
  INDEX `idx_sensor_plant_time` (`plant_id`, `recorded_at`),
  CONSTRAINT `fk_sensor_device` FOREIGN KEY (`device_id`) REFERENCES `devices` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_sensor_plant` FOREIGN KEY (`plant_id`) REFERENCES `plants` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Ảnh chụp từ Camera (ESP32-CAM) & kết quả AI thị giác
CREATE TABLE IF NOT EXISTS `camera_captures` (
  `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
  `device_id` INT NOT NULL,
  `plant_id` INT NULL,
  `image_path` VARCHAR(255) NOT NULL,
  `predicted_stage` VARCHAR(50) NULL,
  `stage_confidence` FLOAT NULL,
  `health_status` VARCHAR(50) NULL COMMENT 'healthy, mild_stress, dry_leaf, nutrient_deficiency, disease_risk',
  `health_score` FLOAT NULL COMMENT '0-100',
  `green_ratio` FLOAT NULL,
  `yellow_ratio` FLOAT NULL,
  `brown_ratio` FLOAT NULL,
  `ai_summary` TEXT NULL,
  `captured_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_capture_plant_time` (`plant_id`, `captured_at`),
  CONSTRAINT `fk_capture_device` FOREIGN KEY (`device_id`) REFERENCES `devices` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_capture_plant` FOREIGN KEY (`plant_id`) REFERENCES `plants` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Dự đoán & quyết định từ module AI chăm sóc
CREATE TABLE IF NOT EXISTS `ai_predictions` (
  `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
  `plant_id` INT NOT NULL,
  `sensor_reading_id` BIGINT NULL,
  `capture_id` BIGINT NULL,
  `stage_code` VARCHAR(50) NOT NULL,
  `should_water` TINYINT(1) NOT NULL DEFAULT 0,
  `recommended_pump_sec` INT NOT NULL DEFAULT 0,
  `should_turn_on_light` TINYINT(1) NOT NULL DEFAULT 0,
  `should_turn_on_fan` TINYINT(1) NOT NULL DEFAULT 0,
  `should_turn_on_mister` TINYINT(1) NOT NULL DEFAULT 0,
  `confidence` FLOAT NOT NULL DEFAULT 0.0,
  `model_version` VARCHAR(64) NOT NULL,
  `reasoning` TEXT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_pred_plant_time` (`plant_id`, `created_at`),
  CONSTRAINT `fk_pred_plant` FOREIGN KEY (`plant_id`) REFERENCES `plants` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_pred_sensor` FOREIGN KEY (`sensor_reading_id`) REFERENCES `sensor_readings` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_pred_capture` FOREIGN KEY (`capture_id`) REFERENCES `camera_captures` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Hàng đợi lệnh điều khiển gửi xuống ESP32 (Bơm, Đèn quang hợp, Quạt, Phun sương)
CREATE TABLE IF NOT EXISTS `control_commands` (
  `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
  `device_id` INT NOT NULL,
  `plant_id` INT NULL,
  `prediction_id` BIGINT NULL,
  `source` ENUM('ai_auto', 'manual', 'schedule') NOT NULL DEFAULT 'ai_auto',
  `actuator` ENUM('pump', 'pump_1', 'pump_2', 'grow_light', 'fan', 'mister') NOT NULL,
  `action` ENUM('on', 'off') NOT NULL,
  `intensity` INT NULL COMMENT 'Cường độ hoạt động 0-100 (%)',
  `duration_sec` INT NULL,
  `status` ENUM('pending', 'sent', 'acked', 'failed', 'expired') NOT NULL DEFAULT 'pending',
  `reason` VARCHAR(255) NULL,
  `ack_message` VARCHAR(255) NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `acked_at` DATETIME NULL,
  INDEX `idx_cmd_device_status` (`device_id`, `status`, `created_at`),
  CONSTRAINT `fk_cmd_device` FOREIGN KEY (`device_id`) REFERENCES `devices` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_cmd_plant` FOREIGN KEY (`plant_id`) REFERENCES `plants` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_cmd_pred` FOREIGN KEY (`prediction_id`) REFERENCES `ai_predictions` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. Nhật ký thay đổi giai đoạn sinh trưởng & cảnh báo chăm sóc
CREATE TABLE IF NOT EXISTS `care_logs` (
  `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
  `plant_id` INT NOT NULL,
  `event_type` VARCHAR(64) NOT NULL COMMENT 'stage_changed, watered, alert, ai_recommendation',
  `severity` ENUM('info', 'warning', 'critical') NOT NULL DEFAULT 'info',
  `message` TEXT NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_log_plant_time` (`plant_id`, `created_at`),
  CONSTRAINT `fk_log_plant` FOREIGN KEY (`plant_id`) REFERENCES `plants` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. Trạng thái hiện tại & cường độ của quạt và các máy bơm theo thiết bị
CREATE TABLE IF NOT EXISTS `actuator_states` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `device_id` INT NOT NULL,
  `actuator` VARCHAR(32) NOT NULL COMMENT 'fan, pump_1, pump_2, pump, grow_light, mister',
  `is_on` TINYINT(1) NOT NULL DEFAULT 0,
  `intensity` INT NOT NULL DEFAULT 0 COMMENT '0-100 (%)',
  `pwm_duty` INT NOT NULL DEFAULT 0 COMMENT '0-255 (PWM 8-bit)',
  `duration_sec` INT NULL,
  `auto_off_at` DATETIME NULL,
  `manual_override_until` DATETIME NULL,
  `source` VARCHAR(32) NOT NULL DEFAULT 'default',
  `last_command_id` BIGINT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_device_actuator` (`device_id`, `actuator`),
  CONSTRAINT `fk_state_device` FOREIGN KEY (`device_id`) REFERENCES `devices` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
