# Hệ Thống Giám Sát & Chăm Sóc Cây Theo Giai Đoạn Sinh Trưởng (Backend + AI)

Backend **FastAPI + AI + MySQL** dành cho đề tài hệ thống chăm sóc cây thông minh theo giai đoạn sinh trưởng, kết nối với **ESP32 / ESP32-CAM** qua **HTTP REST**, **WebSocket** và tùy chọn **MQTT**.

## 1. Kiến trúc tổng quan

```text
├── database/
│   └── schema.sql                  # Script tạo CSDL MySQL (9 bảng InnoDB)
├── esp32_firmware_example/
│   └── esp32_client_example/       # Code ESP32-S3 đọc AHT20, BH1750, đất, OLED & L298N
├── docs/
│   └── openapi.yaml                # Đặc tả OpenAPI 3.1.0 + WebSocket cho Frontend
├── best.pt                         # Model YOLOv8 nhận diện bệnh trên lá
├── src/
│   ├── main.py                     # Entrypoint FastAPI + lifecycle + static captures
│   ├── core/
│   │   ├── config.py               # Cấu hình MySQL, ESP32, Camera USB, AI, MQTT (.env)
│   │   ├── database.py             # SQLAlchemy Engine & Session (MySQL / PyMySQL)
│   │   └── security.py             # Xác thực thiết bị ESP32 bằng X-Device-Key
│   ├── models/
│   │   └── entities.py             # ORM models ánh xạ CSDL MySQL
│   ├── schemas/                    # Pydantic v2 schemas cho Sensor, Action History, USB Cam
│   ├── ai/
│   │   ├── anomaly_detector.py     # Phát hiện lỗi cảm biến AHT20 / đất / BH1750
│   │   ├── vision_analyzer.py      # AI thị giác (HSV canopy + YOLOv8 best.pt)
│   │   └── care_predictor.py       # Mô hình ML RandomForest + luật nông học theo giai đoạn
│   ├── services/
│   │   ├── seed_service.py         # Khởi tạo cây mẫu (Cà chua bi, 5 giai đoạn) & esp32-node-01
│   │   ├── care_service.py         # Xử lý telemetry, AI, lưu lịch sử hành động
│   │   ├── usb_camera_service.py   # Đọc & stream camera USB ngoài (chặn cam mặc định index 0)
│   │   ├── ws_manager.py           # WebSocket real-time (ESP32 & Dashboard)
│   │   └── mqtt_service.py         # Cầu nối MQTT tùy chọn cho ESP32
│   └── api/
│       ├── router.py
│       └── routes/                 # health, sensors, actions, camera, ws
└── tests/                          # Unit tests AI & Integration tests API/WebSocket
```

## 2. Sơ đồ chân phần cứng thực tế (ESP32-S3 DevKit - MH1 & MH2)

| Chân ESP32-S3 | Kết nối tới | Chân module | Ghi chú |
|---|---|---|---|
| `3V3` | AHT20, BH1750, OLED, Cảm biến đất | `VCC` | Nguồn 3.3V cho cảm biến (không cấp động cơ) |
| `GND` | Tất cả module + nguồn 5V L298N | `GND` | Bắt buộc nối chung GND |
| `GPIO8` | AHT20 (`0x38`), BH1750 (`0x23`), OLED (`0x3C`) | `SDA` | Dữ liệu I2C chung bus |
| `GPIO9` | AHT20 (`0x38`), BH1750 (`0x23`), OLED (`0x3C`) | `SCL` | Xung nhịp I2C chung bus |
| `GPIO7` (MH1) / `GPIO18` (MH2) | Cảm biến độ ẩm đất điện dung | `AO` | Analog ADC (đất càng ướt ADC càng nhỏ) |
| `GPIO17` | Driver L298N (Kênh A - Quạt 5V) | `ENA` | PWM 1 kHz, 8-bit (tháo jumper ENA) |
| `GPIO16` / `GPIO15` | Driver L298N (Kênh A - Quạt 5V) | `IN1` / `IN2` | Điều khiển chiều quạt (`OUT1`/`OUT2`) |
| `GPIO4` | Driver L298N (Kênh B - Bơm 5V) | `ENB` | PWM 1 kHz, 8-bit (tháo jumper ENB) |
| `GPIO6` / `GPIO5` | Driver L298N (Kênh B - Bơm 5V) | `IN3` / `IN4` | Điều khiển chiều bơm (`OUT3`/`OUT4`) |
| `GPIO0` | Nút `BOOT` trên board | — | Nhấn để `ALL OFF` (tắt hết bơm/quạt) |

## 3. Các Module AI tích hợp

1. **AI Phát hiện bất thường (`SensorAnomalyDetector`)**:
   - Kiểm tra dải vật lý của **AHT20/DHT** (nhiệt độ, độ ẩm không khí), cảm biến độ ẩm đất và **BH1750** (lux).
   - Phát hiện giá trị `NaN/Inf` hoặc nhảy vọt đột ngột so với lịch sử gần nhất trong MySQL.
2. **AI Thị giác máy tính Camera (`PlantVisionAnalyzer`)**:
   - Nhận ảnh JPEG/PNG từ **ESP32-CAM** (`POST /api/v1/esp32/camera`).
   - Phân tích độ phủ tán lá (`canopy_coverage`), tỷ lệ lá xanh / vàng / nâu (`green_ratio`, `yellow_ratio`, `brown_ratio`), sắc tố hoa/quả và hỗ trợ nạp thêm model phân loại `.onnx` qua biến `VISION_ONNX_MODEL_PATH`.
   - Dự đoán giai đoạn sinh trưởng (`germination`, `seedling`, `vegetative`, `flowering`, `fruiting`) và cảnh báo sức khỏe lá (`healthy`, `mild_stress`, `nutrient_deficiency`, `disease_risk`).
3. **AI Dự đoán & Ra quyết định chăm sóc theo giai đoạn (`StageAwareCarePredictor`)**:
   - Kết hợp mô hình **RandomForest (scikit-learn)** (tự huấn luyện bootstrap và lưu vào `storage/models/care_model.joblib`, có API `/api/v1/ai/retrain`) với ngưỡng tối ưu từng giai đoạn sinh trưởng trong MySQL.
   - Đưa ra quyết định bật/tắt **Bơm nước** (kèm thời gian bơm theo giây và cơ chế cooldown chống ngập úng), **Đèn quang hợp**, **Quạt thông gió**, **Phun sương** kèm giải thích tiếng Việt.

## 4. Cài đặt & Chạy với MySQL

### Bước 1: Tạo cơ sở dữ liệu MySQL
Chạy file `database/schema.sql` trong MySQL Workbench / CLI:
```sql
SOURCE database/schema.sql;
```
*(Backend cũng tự tạo bảng nếu chưa có và tự seed dữ liệu mẫu gồm loài `tomato`, 5 giai đoạn sinh trưởng, cây `Cà chua bi #1` và thiết bị `esp32-node-01`.)*

### Bước 2: Cài đặt thư viện Python
```bash
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```

### Bước 3: Cấu hình `.env`
```bash
copy .env.example .env
```
Chỉnh thông tin kết nối MySQL trong `.env`:
```env
MYSQL_HOST=127.0.0.1
MYSQL_PORT=3306
MYSQL_USER=root
MYSQL_PASSWORD=your_password
MYSQL_DATABASE=smart_plant_care
```

### Bước 4: Khởi chạy server
```bash
uvicorn src.main:app --host 0.0.0.0 --port 8000 --reload
```
Truy cập Swagger API docs tại: `http://localhost:8000/docs`

## 5. Danh sách API tinh gọn & Kết nối ESP32 / Camera USB

- **Cảm biến (Sensors)**:
  - `POST /api/v1/sensors/telemetry` (Header `X-Device-Key`): ESP32 gửi độ ẩm đất, AHT20 (nhiệt độ/độ ẩm KK), BH1750 (lux) và nhận ngay lệnh điều khiển.
  - `GET /api/v1/sensors/latest` & `GET /api/v1/sensors/readings`: Web lấy thông số cảm biến mới nhất và lịch sử biểu đồ.
- **Hành động & Lịch sử tưới/quạt (Actions & History)**:
  - `POST /api/v1/actions/trigger`: Web kích hoạt bật/tắt `pump`, `fan`, `grow_light`, `mister`, lưu lịch sử và đẩy xuống ESP32.
  - `GET /api/v1/actions/history`: Web lấy lịch sử toàn bộ hành động (cả AI tự động và thủ công từ Web).
  - `GET /api/v1/actions/pending/{device_code}` & `POST /api/v1/actions/{command_id}/ack`: ESP32 lấy lệnh chờ và xác nhận đã chạy.
- **Camera USB ngoài (không dùng cam mặc định `index 0` của máy)**:
  - `GET /api/v1/camera/usb/devices`: Dò các camera USB gắn ngoài (`index >= 1`).
  - `GET /api/v1/camera/usb/stream?camera_index=1`: Truyền luồng video MJPEG trực tiếp lên Web.
  - `POST /api/v1/camera/usb/capture?camera_index=1`: Chụp ảnh từ camera USB ngoài, chạy AI (`best.pt` + HSV) và lưu lịch sử.
  - `GET /api/v1/camera/captures`: Danh sách ảnh và kết quả phân tích AI.
- **WebSocket Real-time**:
  - `ws://<server-ip>:8000/ws/esp32/{device_code}?api_key=...`: kênh 2 chiều cho ESP32.
  - `ws://<server-ip>:8000/ws/dashboard`: đẩy real-time sự kiện `telemetry`, `action_history`, `camera_analysis` lên Web.

## 6. Chạy kiểm thử (Tests)
```bash
pytest -v
```
