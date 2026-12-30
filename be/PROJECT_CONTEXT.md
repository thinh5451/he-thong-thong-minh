# PROJECT CONTEXT — Hệ Thống Chăm Sóc Cây Theo Giai Đoạn Sinh Trưởng

> File tổng hợp toàn bộ ngữ cảnh kỹ thuật, phần cứng, cấu trúc `src`, API, AI và trạng thái hiện tại để các phiên chat tiếp theo có thể tiếp tục làm việc chính xác ngay lập tức.

---

## 1. Mục tiêu & Ngăn xếp công nghệ
- **Đề tài**: Hệ thống giám sát và chăm sóc cây trồng thông minh theo **5 giai đoạn sinh trưởng** (`germination`, `seedling`, `vegetative`, `flowering`, `fruiting`).
- **Backend**: Python 3.12 (`.\.venv\`), FastAPI + Uvicorn, Pydantic v2, SQLAlchemy 2 + PyMySQL.
- **Database**: MySQL (`MySQL84` đang chạy trên Windows tại `127.0.0.1:3306`, schema tại `database/schema.sql`).
- **AI Modules**:
  - `scikit-learn` (`RandomForestClassifier` + `RandomForestRegressor`) cho quyết định tưới/quạt/đèn/phun sương theo giai đoạn.
  - `OpenCV / Pillow / NumPy` + **YOLO11 (`giai_doan.pt` nhận diện 4 giai đoạn + `suc_khoe.pt` nhận diện lá khỏe/bệnh lá/sâu hại)** cho phân tích ảnh tán lá & bệnh cây.
- **Phần cứng IoT**: **ESP32-S3 DevKit** kết nối qua WiFi (HTTP REST / WebSocket / tùy chọn MQTT) + **Camera USB ngoài** gắn trực tiếp qua cổng USB máy chủ Backend.

---

## 2. Sơ đồ chân phần cứng đã chốt (ESP32-S3 — Mô hình 1 & Mô hình 2)

| Chân ESP32-S3 | Kết nối tới | Chân module | Ghi chú |
|---|---|---|---|
| `3V3` | AHT20, BH1750, OLED, Cảm biến đất | `VCC` | Nguồn 3.3V cho cảm biến (không cấp động cơ) |
| `GND` | Tất cả module + nguồn 5V L298N | `GND` | **Bắt buộc nối chung GND** |
| `GPIO8` | AHT20 (`0x38`), BH1750 (`0x23`), OLED (`0x3C`) | `SDA` | Bus I2C chung |
| `GPIO9` | AHT20 (`0x38`), BH1750 (`0x23`), OLED (`0x3C`) | `SCL` | Bus I2C chung |
| `GPIO7` (MH1) / `GPIO18` (MH2) | Cảm biến độ ẩm đất điện dung | `AO` | Analog ADC 12-bit (đất càng ướt ADC càng nhỏ) |
| `GPIO17` | Driver L298N (Kênh A — Quạt DC 5V) | `ENA` | PWM 1 kHz, 8-bit (tháo jumper ENA) |
| `GPIO16` / `GPIO15` | Driver L298N (Kênh A — Quạt DC 5V) | `IN1` / `IN2` | Điều khiển hướng quạt (`OUT1`/`OUT2`) |
| `GPIO4` | Driver L298N (Kênh B — Bơm DC 5V) | `ENB` | PWM 1 kHz, 8-bit (tháo jumper ENB) |
| `GPIO6` / `GPIO5` | Driver L298N (Kênh B — Bơm DC 5V) | `IN3` / `IN4` | Điều khiển hướng bơm (`OUT3`/`OUT4`) |
| `GPIO0` | Nút `BOOT` trên board | — | Nhấn = `ALL OFF` (tắt hết quạt & bơm) |
| `USB (CH343)` | Máy tính | — | Nạp code & xuất log UART 115200 |

- **Firmware ESP32-S3**: `esp32_firmware_example/esp32_client_example/esp32_client_example.ino`
  - Hỗ trợ truyền nhận 2 chiều trực tiếp qua **dây USB Serial (`115200` baud, `#define USE_WIFI 0` mặc định — không cần WiFi/HTTP API)**, đồng thời có tùy chọn `#define USE_WIFI 1` nếu muốn gửi qua WiFi.
  - Đã cấu hình `#define MODEL_NUMBER 1` (`esp32-node-01`, `GPIO7`) hoặc `2` (`esp32-node-02`, `GPIO18`), điều khiển quạt & bơm theo PWM `intensity` (`0..100%`) và gửi `ack` + trạng thái thiết bị thực tế về Backend.

---

## 3. Cấu trúc mã nguồn hiện tại

```text
├── .env / .env.example                 # Cấu hình MySQL, ESP32, Camera USB, AI, MQTT
├── giai_doan.pt                      # Model YOLO11 nhận diện 4 giai đoạn (nay_mam, cay_con, phat_trien, thu_hoach)
├── suc_khoe.pt                       # Model YOLO11 nhận diện sức khỏe lá (la_khoe, benh_dom_la, benh_thoi_la, la_sau_hai)
├── database/schema.sql                 # 9 bảng MySQL InnoDB (có cột control_commands.reason)
├── docs/openapi.yaml                   # OpenAPI 3.1.0 + x-websockets + x-static-files cho FE
├── esp32_firmware_example/
│   └── esp32_client_example/esp32_client_example.ino
├── requirements.txt
├── src/
│   ├── main.py                         # FastAPI app, lifespan (init_db, seed, warm AI, MQTT), static /captures
│   ├── core/
│   │   ├── config.py                   # Pydantic Settings (MySQL, USB camera, AI guardrails, ESP32 auth)
│   │   ├── database.py                 # SQLAlchemy engine & SessionLocal (autoflush=False)
│   │   └── security.py                 # verify_esp32_device qua header X-Device-Key
│   ├── models/entities.py              # 9 ORM entities: PlantSpecies, GrowthStage, Plant, Device, SensorReading, CameraCapture, AIPrediction, ControlCommand, CareLog
│   ├── schemas/                        # esp32.py, plant.py, sensor.py, ai.py
│   ├── ai/
│   │   ├── anomaly_detector.py         # SensorAnomalyDetector: kiểm tra lỗi phần cứng & spike AHT20/đất/BH1750
│   │   ├── vision_analyzer.py          # PlantVisionAnalyzer: HSV tán lá (đã tách nền đất) + YOLOv8 best.pt
│   │   └── care_predictor.py           # StageAwareCarePredictor: RandomForest + ngưỡng giai đoạn -> care_model.joblib
│   ├── services/
│   │   ├── seed_service.py             # Seed mặc định: species 'tomato' (5 giai đoạn), plant #1, device 'esp32-node-01'
│   │   ├── care_service.py             # CareService: ingest_telemetry -> AI -> queue ControlCommand & CareLog; process_camera_upload
│   │   ├── usb_camera_service.py       # UsbCameraService: đọc & MJPEG stream camera USB (index >= 1, CHẶN index 0)
│   │   ├── ws_manager.py               # WebSocketManager cho /ws/esp32/{device_code} & /ws/dashboard
│   │   ├── serial_service.py           # SerialBridgeService: đọc/ghi JSON 2 chiều với ESP32 qua dây USB (COM)
│   │   └── mqtt_service.py             # MQTTBridgeService (tùy chọn khi MQTT_ENABLED=true)
│   └── api/
│       ├── router.py                   # Gắn 4 router tinh gọn: health, sensors, actions, camera
│       └── routes/
│           ├── health.py
│           ├── sensors.py              # POST /telemetry, GET /realtime (JSON/SSE), GET /latest, GET /readings
│           ├── actions.py              # POST /control, GET /status, POST /trigger, GET /history, GET /pending/{device_code}, POST /{command_id}/ack
│           ├── camera.py               # GET /usb/devices, GET /usb/stream, POST /usb/capture, GET /captures
│           └── ws.py                   # /ws/esp32/{device_code}, /ws/dashboard
└── tests/
    ├── conftest.py                     # TestClient dùng SQLite tạm để cô lập test
    ├── test_ai_modules.py              # 3 unit tests AI
    └── test_api_esp32.py               # 5 integration tests API + USB camera + WebSocket
```

---

## 4. Chi tiết các Module AI & Quy ước quan trọng

1. **`SensorAnomalyDetector` (`src/ai/anomaly_detector.py`)**:
   - Giới hạn hợp lệ: `SOIL 0..100%`, `TEMP -5..60°C`, `AIR_HUM 5..100%`, `LIGHT 0..150000 lux`.
   - Kiểm tra đột biến so với bản ghi gần nhất (`|ΔT| > 12°C`, `|ΔH| > 35%`, `|ΔSoil| > 45%`).
2. **`PlantVisionAnalyzer` (`src/ai/vision_analyzer.py`)**:
   - Đã xử lý tách nền đất nâu tối (`dilate` quanh vùng lá xanh/vàng + lọc `V >= 55`) để không nhận nhầm nền đất chậu cây thành lá bị bệnh.
   - Khi `giai_doan.pt` và `suc_khoe.pt` tồn tại ở thư mục gốc, `CareService` tự nạp cả 2 model qua `ultralytics.YOLO`:
     - `giai_doan.pt` (`{0: 'nay_mam', 1: 'cay_con', 2: 'phat_trien', 3: 'thu_hoach'}`) ánh xạ sang giai đoạn chuẩn (`germination`, `seedling`, `vegetative`, `fruiting`).
     - `suc_khoe.pt` (`{0: 'la_khoe', 1: 'benh_dom_la', 2: 'benh_thoi_la', 3: 'la_sau_hai'}`) phân loại `healthy` vs `disease_risk` / `mild_stress` và vẽ bounding box trực tiếp trên `/api/v1/camera/usb/ai-stream`.
   - Trong `tests/test_ai_modules.py`, `PlantVisionAnalyzer()` được gọi không tham số để giữ unit test chạy nhanh & xác định theo HSV.
3. **`StageAwareCarePredictor` (`src/ai/care_predictor.py`)**:
   - Tự huấn luyện bootstrap `RandomForestClassifier` (4 đầu ra: `pump`, `grow_light`, `fan`, `mister`) + `RandomForestRegressor` (`recommended_pump_sec`) và lưu vào `storage/models/care_model.joblib`.
   - Kết hợp guardrail theo bảng `growth_stages` trong MySQL và cooldown máy bơm (`PUMP_COOLDOWN_SECONDS=180`, `MAX_PUMP_DURATION_SECONDS=30`).
4. **Lưu ý SQLAlchemy `autoflush=False`**:
   - Trong `care_service.py`, bắt buộc có `db.flush()` sau `_enqueue_ai_commands(...)` trước khi truy vấn `ControlCommand` `status == 'pending'`.
5. **Camera USB ngoài (`src/services/usb_camera_service.py`)**:
   - **Tuyệt đối không dùng camera mặc định của máy (`index 0`)**: `validate_external_index` ném `DefaultCameraBlockedError` (HTTP `400`) nếu `camera_index == 0`, và `list_external_cameras` chỉ quét từ `1..max_scan`.
   - Chia sẻ handle/frame cache an toàn đa luồng giữa `/api/v1/camera/usb/stream` (MJPEG) và `/api/v1/camera/usb/capture` (tránh xung đột mở 2 lần cùng cổng USB trên Windows DirectShow `CAP_DSHOW`).

---

## 5. Danh sách API tinh gọn cho Frontend (`docs/openapi.yaml`)

- **Health**:
  - `GET /api/v1/health`
- **Sensors (Lấy thông số từ cảm biến)**:
  - `POST /api/v1/sensors/telemetry` *(Header `X-Device-Key`)* — ESP32 gửi số đo, nhận về `commands`.
  - `GET /api/v1/sensors/realtime?device_code=esp32-node-01` — Lấy thông số môi trường realtime (nhiệt độ, độ ẩm không khí, ánh sáng, độ ẩm đất) dạng JSON hoặc SSE stream (`?stream=true` / `Accept: text/event-stream`).
  - `GET /api/v1/sensors/latest?device_code=esp32-node-01` — Web lấy số đo mới nhất + giai đoạn cây.
  - `GET /api/v1/sensors/readings?device_code=esp32-node-01&limit=50` — Lịch sử cảm biến cho biểu đồ.
- **Actions & History (Hành động bơm tưới, quạt… & lịch sử hiển thị lên Web)**:
  - `POST /api/v1/actions/control` — Bật/tắt và chỉnh cường độ (`0..100%`) cho `fan`, `pump_1`, `pump_2` (riêng lẻ hoặc đồng thời).
  - `GET /api/v1/actions/status?device_code=esp32-node-01` — Nhận biết trạng thái đang mở/tắt (`is_on`, `state`) và cường độ (`intensity %`, `pwm_duty 0..255`) của quạt & 2 máy bơm (JSON hoặc SSE `?stream=true`).
  - `POST /api/v1/actions/trigger` — Web bật/tắt 1 thiết bị (`pump`, `pump_1`, `pump_2`, `fan`, `grow_light`, `mister`) kèm `intensity` -> lưu DB + gửi ESP32 + đẩy WS `action_history` & `actuator_status`.
  - `GET /api/v1/actions/history?device_code=esp32-node-01` — Lịch sử tất cả hành động (cả `ai_auto` và `manual`).
  - `GET /api/v1/actions/pending/{device_code}` & `POST /api/v1/actions/{command_id}/ack` *(Header `X-Device-Code`, `X-Device-Key`)*.
- **USB Camera & Vision AI (Camera ngoài qua USB)**:
  - `GET /api/v1/camera/usb/devices?max_scan=5` — Liệt kê camera USB ngoài (`index >= 1`).
  - `GET /api/v1/camera/usb/stream?camera_index=1&fps=12` — Stream MJPEG cho thẻ `<img>` trên Web.
  - `POST /api/v1/camera/usb/capture?device_code=esp32-node-01&camera_index=1` — Chụp ảnh + phân tích AI (`HSV + best.pt`) + lưu DB + đẩy WS `camera_analysis`.
  - `GET /api/v1/camera/captures?device_code=esp32-node-01` — Lịch sử ảnh & kết quả phân tích.
- **Static & WebSockets**:
  - `GET /captures/{image_path}` — Hiển thị ảnh đã chụp từ `storage/captures/`.
  - `WS /ws/dashboard` — Nhận sự kiện real-time: `telemetry`, `action_history`, `camera_analysis`.
  - `WS /ws/esp32/{device_code}?api_key=...` — Kênh WebSocket 2 chiều cho ESP32.

---

## 6. Lệnh chạy & Trạng thái kiểm thử mới nhất

- **Chạy Backend**:
  ```powershell
  .\.venv\Scripts\python.exe -m uvicorn src.main:app --host 0.0.0.0 --port 8000 --reload
  ```
- **Chạy kiểm thử**:
  ```powershell
  .\.venv\Scripts\python.exe -m pytest -v
  ```
  - Kết quả lần chạy cuối (09/12/2026): **8/8 tests passed** (dùng SQLite tạm cho DB test và mock `VideoCapture` cho test camera USB).

---

## 7. Những việc cần lưu ý / bước tiếp theo ở phiên chat mới

1. **Kết nối MySQL thực tế**:
   - Dịch vụ Windows `MySQL84` đang chạy ở `127.0.0.1:3306`, nhưng ở lần thử trước với `root` / `123456` MySQL trả lỗi `1045 Access denied`.
   - Cần người dùng cập nhật đúng `MYSQL_PASSWORD` trong `.env` (hoặc đổi mật khẩu `root` MySQL thành `123456`), sau đó chạy `database/schema.sql` (nếu bảng `control_commands` đã tạo từ phiên trước thì đảm bảo có cột `reason VARCHAR(255) NULL`).
2. **Test phần cứng thật**:
   - Cắm camera USB ngoài, gọi `GET /api/v1/camera/usb/devices` để xác nhận `camera_index` thực tế (`1`, `2`,...).
   - Cập nhật `SERVER_URL` trong `esp32_client_example.ino` thành IP LAN của máy chạy Backend và nạp cho ESP32-S3.
3. **Kết nối Frontend (FE)**:
   - Giao file `docs/openapi.yaml` cho FE để nối REST API, `<img src="http://localhost:8000/api/v1/camera/usb/stream?camera_index=1">` và `ws://localhost:8000/ws/dashboard`.
