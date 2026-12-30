function jitter(val, delta, min, max, decimals = 1) {
  const next = val + (Math.random() * 2 - 1) * delta;
  return Number(Math.max(min, Math.min(max, next)).toFixed(decimals));
}

export function createInitialTelemetry() {
  return {
    temperature: 24.8,
    airHumidity: 70.5,
    soilMoisture: 66.2,
    lightLux: 13800,
    timestamp: new Date().toISOString(),
  };
}

export function generateSeedHistory(points = 6, intervalMs = 5 * 60 * 1000) {
  const list = [];
  let current = createInitialTelemetry();
  const now = Date.now();
  for (let i = points - 1; i >= 0; i -= 1) {
    current = {
      temperature: jitter(current.temperature, 0.35, 16, 38, 1),
      airHumidity: jitter(current.airHumidity, 1.1, 35, 95, 1),
      soilMoisture: jitter(current.soilMoisture, 0.8, 20, 95, 1),
      lightLux: jitter(current.lightLux, 600, 500, 35000, 0),
      timestamp: new Date(now - i * intervalMs).toISOString(),
    };
    list.push(current);
  }
  return list;
}

export function simulateNextTelemetry(prev, devices = []) {
  const pump = devices.find((d) => d.type === 'pump');
  const fan = devices.find((d) => d.type === 'fan');
  const light = devices.find((d) => d.type === 'light');
  const mister = devices.find((d) => d.type === 'mister');

  const tempDrift = (fan?.isOn ? -0.25 : 0.12) + (mister?.isOn ? -0.3 : 0);
  const soilDrift = pump?.isOn ? 1.2 : -0.3;
  const humDrift = (mister?.isOn ? 1.4 : 0) + (fan?.isOn ? -0.4 : 0.2);
  const lightShift = light?.isOn ? 400 : 0;

  return {
    temperature: jitter(prev.temperature + tempDrift, 0.25, 15, 38, 1),
    airHumidity: jitter(prev.airHumidity + humDrift, 0.8, 35, 95, 1),
    soilMoisture: jitter(prev.soilMoisture + soilDrift, 0.4, 20, 95, 1),
    lightLux: jitter(prev.lightLux + lightShift * 0.1, 420, 500, 35000, 0),
    timestamp: new Date().toISOString(),
  };
}
