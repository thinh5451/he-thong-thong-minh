# AgriSense Mobile — Ứng Dụng Di Động Quản Lý Vườn Cải Bẹ Xanh (React Native / Expo)

Thư mục `d:\HTTM(thi)\mobile` chứa mã nguồn **Mobile App** cho đồ án **INF1203** (Phụ lục 02: *"Giám sát, tra cứu, cảnh báo; điều khiển từ xa chỉ khi được phép và an toàn"*).

## 1. Cấu trúc thư mục

```text
mobile/
├── App.js                             # Entry app + Bottom Tab Shell
├── app.json                           # Cấu hình Expo (Android/iOS)
├── package.json
└── src/
    ├── config/
    │   ├── env.js                     # URL Backend API, Camera & PIN an toàn (1234)
    │   └── gardenDefaults.js          # Cấu hình Vườn Cải bẹ xanh, 4 cảm biến, thiết bị, sâu bệnh
    ├── constants/
    │   └── theme.js                   # Bảng màu Moon (Dark) & Light Mode
    ├── context/
    │   └── MobileGardenContext.js     # State thời gian thực, khóa an toàn & AI
    ├── services/
    │   ├── telemetryService.js
    │   └── aiService.js
    ├── utils/
    │   ├── formatters.js
    │   └── fuzzyEngine.js
    ├── components/
    │   ├── HeaderBar.js               # Nút chuyển Moon / Light & trạng thái khóa
    │   ├── BottomTabBar.js            # 4 tab chính
    │   ├── SensorCard.js
    │   └── StatusBadge.js
    └── screens/
        ├── MonitorScreen.js           # Giám sát 4 cảm biến Cải bẹ xanh + AI Fuzzy
        ├── CameraAiScreen.js          # Camera + Mode Nhận diện sâu bệnh AI
        ├── ControlScreen.js           # Điều khiển từ xa có PIN mở khóa (1234) + E-STOP
        └── AlertsScreen.js            # Cảnh báo, nhật ký & cài đặt kết nối
```

## 2. Cách chạy ứng dụng Mobile

```powershell
cd d:\HTTM(thi)\mobile
npm.cmd install
npx.cmd expo start
```

- Mở app **Expo Go** trên điện thoại Android/iOS và quét mã QR để chạy trực tiếp trên điện thoại thật.
- Hoặc nhấn `a` (Android Emulator) / `i` (iOS Simulator).
