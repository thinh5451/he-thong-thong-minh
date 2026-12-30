export const DEFAULT_ZONES = [
  {
    id: 'zone-cai-be-xanh',
    name: 'Vườn Cải bẹ xanh thông minh',
    cropType: 'Cải bẹ xanh (Brassica juncea)',
    areaM2: 35,
    cameraId: 'cam-01',
    status: 'online',
  },
];

// Ngưỡng chuẩn tối ưu cho cây Cải bẹ xanh
export const DEFAULT_THRESHOLDS = {
  temperature: { min: 15, max: 32, optimalMin: 18, optimalMax: 28, unit: '°C' },
  airHumidity: { min: 50, max: 85, optimalMin: 60, optimalMax: 80, unit: '%' },
  soilMoisture: { min: 45, max: 85, optimalMin: 60, optimalMax: 78, unit: '%' },
  lightLux: { min: 3000, max: 32000, optimalMin: 8000, optimalMax: 22000, unit: 'lux' },
};

export const DEFAULT_DEVICES = [
  {
    id: 'pump-01',
    zoneId: 'zone-cai-be-xanh',
    name: 'Máy bơm tưới nước',
    type: 'pump',
    isOn: false,
    powerPercent: 0,
    mode: 'auto', // 'auto' | 'manual'
    lastUpdatedBy: 'AI Fuzzy Engine',
    online: true,
    safetyLock: false,
    description: 'Giữ độ ẩm đất tối ưu 60–78% giúp lá cải xanh non và giòn.',
  },
  {
    id: 'spray-01',
    zoneId: 'zone-cai-be-xanh',
    name: 'Máy bơm phun thuốc',
    type: 'spray',
    isOn: false,
    powerPercent: 0,
    mode: 'manual',
    lastUpdatedBy: 'Hệ thống HMI',
    online: true,
    safetyLock: false,
    description: 'Phun thuốc/chế phẩm sinh học phòng trừ sâu tơ, bọ nhảy, đốm lá.',
  },
  {
    id: 'fan-01',
    zoneId: 'zone-cai-be-xanh',
    name: 'Quạt thông gió đối lưu',
    type: 'fan',
    isOn: true,
    powerPercent: 55,
    mode: 'auto',
    lastUpdatedBy: 'AI Fuzzy Engine',
    online: true,
    safetyLock: false,
    description: 'Hạ nhiệt và giảm ẩm bề mặt lá, phòng bệnh thối nhũn & phấn trắng.',
  },
  {
    id: 'servo-01',
    zoneId: 'zone-cai-be-xanh',
    name: 'Mái che tự động',
    type: 'servo',
    isOn: false,
    powerPercent: 0,
    mode: 'manual',
    lastUpdatedBy: 'Hệ thống HMI',
    online: true,
    safetyLock: false,
    description: 'Điều khiển góc quay Servo 180° (0–180°, GPIO36).',
  },
];

export const DEFAULT_CAMERAS = [
  {
    id: 'cam-01',
    zoneId: 'zone-cai-be-xanh',
    name: 'CAM-01 · Luống Cải bẹ xanh (AI Vision)',
    sourceType: 'simulated', // 'simulated' | 'webcam' | 'stream'
    streamUrl: 'http://localhost:8000/api/v1/camera/usb/ai-stream?device_code=esp32-node-02&camera_index=0&fps=6&analyze_every_n=5',
    resolution: '1280×720',
    fps: 24,
    online: true,
  },
];

export const HISTORY_CONFIG = {
  INTERVAL_MS: 5 * 60 * 1000, // 5 phút cập nhật lịch sử một lần
  MAX_ENTRIES: 50,            // Đạt 50 lần thì tự động xóa lịch sử cũ
};

export const AI_MODEL_METRICS = {
  visionModel: {
    name: 'YOLOv8n-MustardPest (Cải bẹ xanh)',
    dataset: 'Ảnh lá Cải bẹ xanh thực nghiệm & PlantVillage (3.420 ảnh)',
    precision: 94.8,
    recall: 93.1,
    f1Score: 93.9,
    avgLatencyMs: 40,
    classes: 6,
  },
  fuzzyController: {
    name: 'Mamdani Fuzzy Inference Engine (Cải bẹ xanh)',
    rulesCount: 27,
    evalTimeMs: 4,
    waterSavingsPercent: 28.4,
    stabilityScore: 96.5,
  },
};
