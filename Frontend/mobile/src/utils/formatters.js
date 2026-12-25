export function formatTime(dateInput) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  return d.toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatSensorValue(value, key) {
  if (value === null || value === undefined) return '--';
  const num = Number(value);
  if (key === 'lightLux') return Math.round(num).toLocaleString('vi-VN');
  return num.toFixed(1);
}

export function getSensorStatus(value, threshold) {
  if (!threshold) return 'normal';
  if (value < threshold.min || value > threshold.max) return 'critical';
  if (value < threshold.optimalMin || value > threshold.optimalMax) return 'warning';
  return 'normal';
}
