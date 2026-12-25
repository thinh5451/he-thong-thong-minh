# AgriSense Web — Giao Diện Quản Lý Vườn Cải Bẹ Xanh Thông Minh (ReactJS)

Thư mục `d:\HTTM(thi)\web` chứa toàn bộ mã nguồn **Web Frontend (ReactJS + Vite + Tailwind CSS)** tách riêng khỏi phần Mobile (`..\mobile`).

## Cấu trúc thư mục `web/`

```text
web/
├── index.html
├── package.json
├── vite.config.js
├── tailwind.config.js
├── .env.example
└── src/
    ├── main.jsx
    ├── index.css
    ├── app/               # App.jsx, router.jsx, GardenContext.jsx
    ├── config/            # env.js, navigation.js, gardenDefaults.js
    ├── constants/         # sensorTypes.js, pestCatalog.js
    ├── services/          # httpClient, realtimeClient, telemetryService, aiService, exportService
    ├── utils/             # formatters.js, fuzzyEngine.js
    ├── components/ui/     # Badge, Card, DataTable, Modal, RadialGauge, StatCard, ToggleSwitch, TrendChart
    ├── layouts/           # DashboardLayout, Sidebar, Topbar (nút Moon/Light, E-STOP)
    └── features/          # dashboard, environment, camera, pest-detection, devices, ai-brain, alerts, settings
```

## Lệnh chạy & build

```powershell
cd d:\HTTM(thi)\web
npm.cmd install
npm.cmd run dev      # Chạy dev server tại http://localhost:5173/
npm.cmd run build    # Build bản production ra thư mục dist/
```
