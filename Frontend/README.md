# Hệ thống Giám sát Vườn Thông minh (Cải bẹ xanh · IoT & AI)

Dự án **Hệ thống giám sát vườn** (môn Hệ thống Thông minh — INF1203) gồm 3 giao diện tách biệt kết nối đồng bộ với Backend AI & ESP32 qua mạng LAN (`192.168.69.103:8000`):

- **`web/`**: Trang Web Dashboard giám sát vườn dành cho người quản lý.
- **`hmi/`**: Trang Web HMI điều khiển thiết bị tại chỗ / từ xa (máy bơm, quạt, E-STOP).
- **`mobile/`**: Ứng dụng di động React Native (Expo SDK 58 / Expo Go).

---

## 1. Cấu trúc thư mục

```text
d:\HTTM(thi)\
├── web/                  # Web Dashboard (React + Vite + TailwindCSS)
├── hmi/                  # Web HMI Điều khiển (React + Vite + TailwindCSS)
├── mobile/               # Mobile App (React Native + Expo SDK 58)
├── api-spec.yaml         # Tài liệu đặc tả API tích hợp Backend
└── README.md             # Tài liệu tổng hợp tiến độ dự án
```

---

## 2. Tiến độ & Công việc đã hoàn thành

### A. Web Dashboard (`web/`)
- **Đổi tên & Giao diện:** Đổi tên thành **Hệ thống giám sát vườn**, hỗ trợ chế độ **Moon / Light**, loại bỏ các thành phần thừa (biểu tượng chuông trên topbar, cấu hình nguồn stream, banner trạng thái lớn) để bố cục gọn gàng, không có khoảng trống.
- **Giám sát Môi trường & Lịch sử (`/environment`):**
  - Hiển thị 4 thông số thực tế: **Nhiệt độ không khí**, **Độ ẩm không khí**, **Độ ẩm đất**, **Cường độ ánh sáng** (loại bỏ pH/EC theo phần cứng thực tế).
  - Biểu đồ **Nhiệt độ & Độ ẩm** và **Cường độ Ánh sáng (Lux)** hiển thị tức thì từ dữ liệu live, kèm chu kỳ lưu lịch sử 5 phút/lần (tự xóa khi đủ 50 lần) và xuất CSV.
  - Bảng **Lịch sử Bơm & Điều khiển Thiết bị** lấy từ `GET /api/v1/actions/history`.
- **Camera & AI Nhận diện (`/pest-detection`):**
  - Gộp **Giám sát sinh trưởng** và **AI Nhận diện sâu bệnh** vào một trang thống nhất.
  - Kết nối luồng MJPEG trực tiếp từ `http://192.168.69.103:8000/api/v1/camera/usb/stream?camera_index=1&fps=12`.
- **Thông báo đẩy 30 giây:** Tự động bật toast thông báo đẩy trong đúng **30 giây** khi có cảnh báo từ `/api/v1/alerts/stream` hoặc khi chỉ số cảm biến vượt ngưỡng.

### B. Web HMI (`hmi/`)
- **Điều khiển 3 thiết bị thực tế:**
  - `pump-01`: Máy bơm tưới nước
  - `spray-01`: Máy bơm phun thuốc
  - `fan-01`: Quạt thông gió đối lưu
- **An toàn & Chống spam lệnh:**
  - Delay **3 giây** cho các nút **START / STOP** từng thiết bị.
  - Nút **E-STOP KHẨN CẤP** (`POST /api/v1/actions/emergency-stop`) ngắt toàn bộ thiết bị ngay lập tức (`0s` delay) và khóa chế độ `MANUAL`.
  - Đồng bộ chuyển chế độ **AUTO / MANUAL** qua `POST /api/v1/actions/mode` (đã sửa lỗi tự bật ngược về `MANUAL`).
- **Camera & Cảnh báo Realtime:**
  - Tích hợp khung **Camera giám sát trực tiếp** ngay trên tab điều khiển.
  - Tích hợp `GET /api/v1/alerts` và SSE `GET /api/v1/alerts/stream` vào bảng **Nhật ký Thao tác & Cảnh báo HMI** và thông báo đẩy 30 giây.
  - Ẩn phần cấu hình kết nối nội bộ và mở rộng bố cục bảng ngưỡng toàn chiều ngang.

### C. Mobile App (`mobile/`)
- **Nâng cấp & Giao diện:**
  - Nâng cấp lên **Expo SDK 58** tương thích Expo Go trên điện thoại.
  - Đổi tên app thành **Hệ thống giám sát vườn**, thiết kế màn hình chờ (Splash Screen) nền tối `#0f172a` với biểu tượng lá xanh và thanh tải màu xanh dương.
- **Giám sát & Thông báo:**
  - Chạy mặc định chế độ `api` (**không fake số liệu giả**).
  - Thêm **nút chuông** trên header kèm badge số lượng chưa đọc, banner **thông báo đẩy 30 giây** và xem chi tiết trong tab **Cài đặt**.
- **Camera AI:**
  - Gộp **Giám sát sinh trưởng** và **Mode Nhận diện sâu bệnh** trên cùng màn hình, hiển thị luồng camera trực tiếp qua `WebView` và bảng **Chú thích Bounding Box (5 lớp bệnh Cải bẹ xanh)**.
- **Điều khiển thiết bị:**
  - Xác thực PIN (`1234`), delay **3 giây** cho công tắc bật/tắt, kết nối `POST /api/v1/actions/control`, `POST /api/v1/actions/mode` và `POST /api/v1/actions/emergency-stop`.

---

## 3. Cấu hình Backend đang sử dụng

- **IP Server:** `192.168.69.103:8000`
- **REST API Base:** `http://192.168.69.103:8000/api/v1`
- **WebSocket:** `ws://192.168.69.103:8000/ws/dashboard`
- **Camera Stream:** `http://192.168.69.103:8000/api/v1/camera/usb/stream?camera_index=1&fps=12`

---

## 4. Lệnh chạy dự án

### Chạy Web Dashboard (`http://localhost:5173`)
```powershell
cd d:\HTTM(thi)\web
npm.cmd run dev
```

### Chạy Web HMI (`http://localhost:5174`)
```powershell
cd d:\HTTM(thi)\hmi
npm.cmd run dev -- --port 5174
```

### Chạy Mobile App (Expo Go qua Tunnel)
```powershell
cd d:\HTTM(thi)\mobile
npx.cmd expo start --tunnel ngrok --clear
```
