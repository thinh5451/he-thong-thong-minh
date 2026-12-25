export const HMI_ENV = {
  MODE: import.meta.env.VITE_HMI_MODE || 'backend_api', // 'local_sim' | 'local_controller' | 'backend_api'
  DEVICE_CODE: import.meta.env.VITE_DEVICE_CODE || 'esp32-node-01',
  LOCAL_CONTROLLER_URL:
    import.meta.env.VITE_LOCAL_CONTROLLER_URL || 'http://192.168.69.103/api',
  API_BASE_URL: import.meta.env.VITE_API_BASE_URL || 'http://192.168.69.103:8000/api/v1',
  WS_URL: import.meta.env.VITE_WS_URL || 'ws://192.168.69.103:8000/ws/dashboard',
};

export const HMI_SENSORS = [
  { key: 'temperature', label: 'Nhiệt độ KK', unit: '°C', color: '#fb923c' },
  { key: 'airHumidity', label: 'Độ ẩm KK', unit: '%', color: '#38bdf8' },
  { key: 'soilMoisture', label: 'Độ ẩm đất', unit: '%', color: '#10b981' },
  { key: 'lightLux', label: 'Ánh sáng', unit: 'lux', color: '#eab308' },
];

export const DEFAULT_THRESHOLDS = {
  temperature: { min: 15, max: 32, optimalMin: 18, optimalMax: 28, unit: '°C' },
  airHumidity: { min: 50, max: 85, optimalMin: 60, optimalMax: 80, unit: '%' },
  soilMoisture: { min: 45, max: 85, optimalMin: 60, optimalMax: 78, unit: '%' },
  lightLux: { min: 3000, max: 32000, optimalMin: 8000, optimalMax: 22000, unit: 'lux' },
};

export const INITIAL_ACTUATORS = [
  {
    id: 'pump-01',
    channel: 'DO-01 / PWM-1',
    name: 'Máy bơm tưới nước',
    type: 'pump',
    isOn: false,
    powerPercent: 0,
    mode: 'manual', // 'auto' | 'manual'
    safetyLock: false,
    online: true,
    lastActionBy: 'Hệ thống HMI',
    description: 'Bơm tưới nước giữ độ ẩm đất 60–78% cho luống Cải bẹ xanh.',
  },
  {
    id: 'spray-01',
    channel: 'DO-02 / PWM-2',
    name: 'Máy bơm phun thuốc',
    type: 'spray',
    isOn: false,
    powerPercent: 0,
    mode: 'manual',
    safetyLock: false,
    online: true,
    lastActionBy: 'Hệ thống HMI',
    description: 'Bơm phun thuốc/chế phẩm sinh học trị sâu tơ, bọ nhảy, đốm lá.',
  },
  {
    id: 'fan-01',
    channel: 'DO-03 / PWM-3',
    name: 'Quạt thông gió đối lưu',
    type: 'fan',
    isOn: false,
    powerPercent: 0,
    mode: 'manual',
    safetyLock: false,
    online: true,
    lastActionBy: 'Hệ thống HMI',
    description: 'Hạ nhiệt nhà kính và làm thoáng tán lá cải.',
  },
  {
    id: 'servo-01',
    channel: 'DO-04 / PWM-4',
    name: 'Mái che tự động',
    type: 'servo',
    isOn: false,
    powerPercent: 0,
    mode: 'manual',
    safetyLock: false,
    online: true,
    lastActionBy: 'Hệ thống HMI',
    description: 'Đóng/mở mái che nắng mưa cho luống Cải bẹ xanh.',
  },
];
