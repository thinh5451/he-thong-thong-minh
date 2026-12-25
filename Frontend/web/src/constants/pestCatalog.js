export const CAMERA_MODES = {
  MONITORING: 'monitoring',
  PEST_DETECTION: 'pest_detection',
};

export const PEST_CATALOG = [
  {
    id: 'healthy',
    code: 'HEALTHY',
    name: 'Cải bẹ xanh khỏe mạnh (Không sâu bệnh)',
    severity: 'none',
    color: '#10b981',
    symptoms: 'Phiến lá cải xanh tươi đồng đều, mép lá nguyên vẹn, không có vết đốm hay lỗ thủng.',
    treatment: 'Duy trì chế độ tưới giữ ẩm 60–78% và ánh sáng hiện tại.',
    recommendedIoTAction: 'Giữ nguyên cấu hình Auto Fuzzy.',
  },
  {
    id: 'diamondback_moth',
    code: 'SÂU_TƠ',
    name: 'Sâu tơ / Sâu xanh ăn lá cải',
    severity: 'high',
    color: '#ef4444',
    symptoms: 'Lá cải bị ăn thủng nhiều lỗ nhỏ li ti (dạng cửa sổ) hoặc khuyết mép lá rõ rệt.',
    treatment: 'Bắt sâu thủ công ở mật độ thấp, phun chế phẩm sinh học Bt (Bacillus thuringiensis) hoặc dầu Neem vào chiều mát.',
    recommendedIoTAction: 'Gửi cảnh báo khẩn cấp, tăng thông gió giảm ẩm đọng trên bẹ cải.',
  },
  {
    id: 'flea_beetle',
    code: 'BỌ_NHẢY',
    name: 'Bọ nhảy hại rau cải (Phyllotreta)',
    severity: 'high',
    color: '#f97316',
    symptoms: 'Hàng loạt lỗ tròn nhỏ li ti như đầu kim trên lá non và lá trưởng thành, cây còi cọc.',
    treatment: 'Giữ ẩm đất đều để hạn chế bọ nhảy đẻ trứng, dùng bẫy dính vàng và chế phẩm sinh học thảo mộc.',
    recommendedIoTAction: 'Kiểm tra độ ẩm đất, kích hoạt tưới giữ ẩm bề mặt luống.',
  },
  {
    id: 'leaf_spot',
    code: 'ĐỐM_LÁ',
    name: 'Bệnh Đốm lá / Đốm vòng (Alternaria)',
    severity: 'medium',
    color: '#eab308',
    symptoms: 'Đốm tròn màu nâu xám có vòng đồng tâm trên lá cải già, dễ lan khi ẩm độ cao kéo dài.',
    treatment: 'Tỉa bỏ lá già nhiễm bệnh ở gốc, tránh tưới đẫm lên tán lá vào chiều tối.',
    recommendedIoTAction: 'Bật quạt thông gió 85% để làm khô tán lá, tạm dừng phun sương.',
  },
  {
    id: 'soft_rot',
    code: 'THỐI_NHŨN',
    name: 'Bệnh Thối nhũn bẹ cải (Soft Rot)',
    severity: 'critical',
    color: '#dc2626',
    symptoms: 'Phần bẹ gốc hoặc gân lá bị úng nước, mềm nhũn và chuyển màu nâu sẫm.',
    treatment: 'Loại bỏ ngay cây bệnh khỏi luống, giảm lượng nước tưới, tăng thông thoáng.',
    recommendedIoTAction: 'Ngắt bơm tưới & phun sương, chạy quạt đối lưu tối đa để hạ ẩm.',
  },
  {
    id: 'yellowing',
    code: 'VÀNG_LÁ',
    name: 'Vàng lá / Sốc nhiệt & Thiếu đạm',
    severity: 'medium',
    color: '#f59e0b',
    symptoms: 'Lá cải chuyển vàng nhạt từ mép hoặc lá gốc, sinh trưởng chậm do nắng nóng > 32°C hoặc thiếu dinh dưỡng.',
    treatment: 'Che lưới giảm nắng, bổ sung phân hữu cơ/đạm sinh học và giữ ẩm ổn định.',
    recommendedIoTAction: 'Bật quạt & phun sương làm mát khi nhiệt độ vượt 28°C.',
  },
];

export const getPestInfoById = (id) =>
  PEST_CATALOG.find((item) => item.id === id) || PEST_CATALOG[0];
