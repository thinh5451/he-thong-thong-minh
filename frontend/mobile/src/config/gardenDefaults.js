export const HISTORY_CONFIG = {
  INTERVAL_MS: 5 * 60 * 1000, // 5 phút cập nhật lịch sử 1 lần
  MAX_ENTRIES: 50,            // Đạt 50 lần thì tự động xóa lịch sử cũ
};

export const GARDEN_INFO = {
  id: 'zone-cai-be-xanh',
  name: 'Vườn Cải bẹ xanh',
  cropType: 'Cải bẹ xanh (Brassica juncea)',
  areaM2: 35,
  cameraName: 'CAM-01 · Luống Cải bẹ xanh',
};

export const SENSOR_CONFIG = [
  {
    key: 'temperature',
    label: 'Nhiệt độ KK',
    unit: '°C',
    icon: 'thermometer-outline',
    color: '#fb923c',
    threshold: { min: 15, max: 32, optimalMin: 18, optimalMax: 28 },
  },
  {
    key: 'airHumidity',
    label: 'Độ ẩm KK',
    unit: '%',
    icon: 'water-outline',
    color: '#38bdf8',
    threshold: { min: 50, max: 85, optimalMin: 60, optimalMax: 80 },
  },
  {
    key: 'soilMoisture',
    label: 'Độ ẩm đất',
    unit: '%',
    icon: 'leaf-outline',
    color: '#10b981',
    threshold: { min: 45, max: 85, optimalMin: 60, optimalMax: 78 },
  },
  {
    key: 'lightLux',
    label: 'Ánh sáng',
    unit: 'lux',
    icon: 'sunny-outline',
    color: '#eab308',
    threshold: { min: 3000, max: 32000, optimalMin: 8000, optimalMax: 22000 },
  },
];

export const INITIAL_DEVICES = [
  {
    id: 'pump-01',
    name: 'Máy bơm tưới nước',
    type: 'pump',
    icon: 'water',
    isOn: false,
    powerPercent: 0,
    mode: 'manual',
    safetyLock: false,
    description: 'Giữ ẩm đất 60–78% cho Cải bẹ xanh',
  },
  {
    id: 'spray-01',
    name: 'Máy bơm phun thuốc',
    type: 'spray',
    icon: 'flask',
    isOn: false,
    powerPercent: 0,
    mode: 'manual',
    safetyLock: false,
    description: 'Phun thuốc/chế phẩm sinh học trị sâu bệnh',
  },
  {
    id: 'fan-01',
    name: 'Quạt thông gió đối lưu',
    type: 'fan',
    icon: 'aperture',
    isOn: false,
    powerPercent: 0,
    mode: 'manual',
    safetyLock: false,
    description: 'Hạ nhiệt & giảm ẩm đọng trên lá cải',
  },
  {
    id: 'servo-01',
    name: 'Mái che tự động',
    type: 'servo',
    icon: 'options-outline',
    isOn: false,
    powerPercent: 0,
    mode: 'manual',
    safetyLock: false,
    description: 'Đóng/mở mái che nắng mưa cho luống Cải bẹ xanh',
  },
];

export const PEST_CATALOG = [
  {
    id: 'healthy',
    name: 'Cải bẹ xanh khỏe mạnh',
    severity: 'none',
    color: '#10b981',
    symptoms: 'Lá cải xanh đều, không lỗ thủng hay đốm nhũn.',
    treatment: 'Duy trì độ ẩm đất 60–78% và chế độ Auto Fuzzy.',
  },
  {
    id: 'diamondback_moth',
    name: 'Sâu tơ / Sâu xanh ăn lá cải',
    severity: 'high',
    color: '#ef4444',
    symptoms: 'Nhiều lỗ thủng nhỏ dạng cửa sổ hoặc khuyết mép lá.',
    treatment: 'Phun chế phẩm sinh học Bt hoặc dầu Neem vào chiều mát.',
  },
  {
    id: 'flea_beetle',
    name: 'Bọ nhảy hại rau cải',
    severity: 'high',
    color: '#f97316',
    symptoms: 'Hàng loạt lỗ tròn li ti như đầu kim trên phiến lá non.',
    treatment: 'Giữ ẩm bề mặt luống, đặt bẫy dính vàng và phun thảo mộc.',
  },
  {
    id: 'leaf_spot',
    name: 'Bệnh Đốm lá / Đốm vòng',
    severity: 'medium',
    color: '#eab308',
    symptoms: 'Đốm nâu xám có vòng đồng tâm trên lá cải già.',
    treatment: 'Tỉa bỏ lá già bệnh, tăng thông gió và tránh tưới đêm.',
  },
  {
    id: 'soft_rot',
    name: 'Bệnh Thối nhũn bẹ cải',
    severity: 'critical',
    color: '#dc2626',
    symptoms: 'Bẹ gốc úng nước, mềm nhũn và chuyển nâu sẫm.',
    treatment: 'Cách ly cây bệnh, ngắt bơm tưới & chạy quạt tối đa.',
  },
];
