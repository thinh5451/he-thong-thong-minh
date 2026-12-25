import { httpClient } from '@/services/httpClient';

function jitter(value, delta, min, max, decimals = 1) {
  const next = value + (Math.random() * 2 - 1) * delta;
  return Number(Math.max(min, Math.min(max, next)).toFixed(decimals));
}

export function createInitialTelemetry(zoneId = 'zone-cai-be-xanh') {
  const base = {
    temperature: 24.8,
    airHumidity: 70.5,
    soilMoisture: 66.2,
    lightLux: 13800,
  };
  return {
    zoneId,
    ...base,
    timestamp: new Date().toISOString(),
  };
}

export function generateSeedHistory(zoneId, points = 8, intervalMs = 5 * 60 * 1000) {
  const history = [];
  let current = createInitialTelemetry(zoneId);
  const now = Date.now();

  for (let i = points - 1; i >= 0; i -= 1) {
    const ts = new Date(now - i * intervalMs).toISOString();
    current = {
      ...current,
      temperature: jitter(current.temperature, 0.35, 16, 38, 1),
      airHumidity: jitter(current.airHumidity, 1.2, 35, 95, 1),
      soilMoisture: jitter(current.soilMoisture, 0.9, 20, 95, 1),
      lightLux: jitter(current.lightLux, 650, 500, 36000, 0),
      timestamp: ts,
    };
    history.push(current);
  }
  return history;
}

export function simulateNextTelemetry(prev, devices = []) {
  const pump = devices.find((d) => d.type === 'pump');
  const fan = devices.find((d) => d.type === 'fan');
  const light = devices.find((d) => d.type === 'light');
  const mister = devices.find((d) => d.type === 'mister');

  const tempDrift = (fan?.isOn ? -0.25 : 0.12) + (mister?.isOn ? -0.35 : 0);
  const soilDrift = pump?.isOn ? 1.4 : -0.32;
  const humDrift = (mister?.isOn ? 1.5 : 0) + (fan?.isOn ? -0.45 : 0.2);
  const lightTargetShift = light?.isOn ? 450 : 0;

  return {
    zoneId: prev.zoneId,
    temperature: jitter(prev.temperature + tempDrift, 0.25, 15, 42, 1),
    airHumidity: jitter(prev.airHumidity + humDrift, 0.8, 30, 96, 1),
    soilMoisture: jitter(prev.soilMoisture + soilDrift, 0.45, 15, 96, 1),
    lightLux: jitter(prev.lightLux + lightTargetShift * 0.1, 450, 300, 38000, 0),
    timestamp: new Date().toISOString(),
  };
}

export function mapBackendTelemetry(raw, zoneId = 'zone-cai-be-xanh') {
  if (!raw) return null;
  return {
    zoneId,
    temperature: Number(raw.temperature ?? 0),
    airHumidity: Number(raw.air_humidity ?? raw.airHumidity ?? 0),
    soilMoisture: Number(raw.soil_moisture ?? raw.soilMoisture ?? 0),
    lightLux: Number(raw.light_intensity ?? raw.lightLux ?? 0),
    isAnomaly: Boolean(raw.is_anomaly),
    anomalyReason: raw.anomaly_reason || null,
    timestamp: raw.recorded_at || raw.server_time || raw.timestamp || new Date().toISOString(),
  };
}

export const telemetryService = {
  async checkHealth() {
    return httpClient.get('/health');
  },

  async fetchLatest(deviceCode = 'esp32-node-01') {
    const raw = await httpClient.get(`/sensors/realtime?device_code=${encodeURIComponent(deviceCode)}`);
    return mapBackendTelemetry(raw);
  },

  async fetchReadings(deviceCode = 'esp32-node-01', limit = 50) {
    const rows = await httpClient.get(
      `/sensors/readings?device_code=${encodeURIComponent(deviceCode)}&limit=${limit}`
    );
    if (!Array.isArray(rows)) return [];
    return [...rows].reverse().map((r) => mapBackendTelemetry(r));
  },

  async fetchActionHistory(deviceCode = 'esp32-node-01', limit = 50) {
    return httpClient.get(
      `/actions/history?device_code=${encodeURIComponent(deviceCode)}&limit=${limit}`
    );
  },
};
