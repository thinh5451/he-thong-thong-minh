# AgriSense Web HMI — Trạm Vận Hành & Điều Khiển Tại Chỗ (INF1203)

Thư mục `d:\HTTM(thi)\hmi` là giao diện **Web HMI độc lập** (chạy riêng tại cổng `5174`), tách biệt hoàn toàn với Website Giám sát (`web/` ở cổng `5173`) và Mobile App (`mobile/`).

## Chức năng chính
- **Điều khiển thiết bị tại chỗ**: Nút **START / STOP**, chuyển chế độ **AUTO (AI Fuzzy) / MANUAL**, thanh công suất **PWM 0–100%** cho 4 thiết bị (*Bơm tưới, Quạt thông gió, Đèn LED quang hợp, Van phun sương*).
- **An toàn E-STOP**: Ngắt khẩn cấp toàn bộ cơ cấu chấp hành và khóa lệnh điều khiển cho đến khi người vận hành mở khóa.
- **Bộ não AI Fuzzy & Giả lập What-If**: Xem luật suy luận Mamdani Fuzzy đang chạy cho Cải bẹ xanh.
- **Cấu hình Ngưỡng & Kết nối Nội bộ**: Hỗ trợ chế độ `HMI Simulator`, `ESP32 Nội bộ (LAN)` (không phụ thuộc Internet) và `Backend API`.

## Cách chạy
```powershell
cd d:\HTTM(thi)\hmi
npm.cmd install
npm.cmd run dev
# Mở http://localhost:5174/
```
