export function formatTime(dateInput) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  return date.toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatDateTime(dateInput) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  return date.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatSensorValue(value, key) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '--';
  }
  const num = Number(value);
  if (key === 'lightLux') return Math.round(num).toLocaleString('vi-VN');
  return num.toFixed(1);
}

export function getSensorHealthStatus(value, threshold) {
  if (!threshold || value === undefined || value === null) return 'normal';
  if (value < threshold.min || value > threshold.max) return 'critical';
  if (value < threshold.optimalMin || value > threshold.optimalMax) return 'warning';
  return 'normal';
}
