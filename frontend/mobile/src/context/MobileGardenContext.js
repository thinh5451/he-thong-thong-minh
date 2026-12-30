import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { HISTORY_CONFIG, INITIAL_DEVICES, PEST_CATALOG } from '../config/gardenDefaults';
import { MOBILE_ENV } from '../config/env';
import { THEMES } from '../constants/theme';
import {
  createInitialTelemetry,
  generateSeedHistory,
  simulateNextTelemetry,
} from '../services/telemetryService';
import { detectPestMobile } from '../services/aiService';
import { computeFuzzyControl } from '../utils/fuzzyEngine';

const MobileGardenContext = createContext(null);

export function MobileGardenProvider({ children }) {
  const [themeMode, setThemeMode] = useState('dark'); // 'dark' (Moon) | 'light'
  const colors = THEMES[themeMode] || THEMES.dark;

  const [dataMode, setDataMode] = useState(MOBILE_ENV.DATA_MODE);
  const [apiBaseUrl, setApiBaseUrl] = useState(MOBILE_ENV.API_BASE_URL);
  const [cameraStreamUrl, setCameraStreamUrl] = useState(MOBILE_ENV.CAMERA_STREAM_URL);

  const [telemetry, setTelemetry] = useState(() =>
    MOBILE_ENV.DATA_MODE === 'mock'
      ? createInitialTelemetry()
      : { temperature: null, airHumidity: null, soilMoisture: null, lightLux: null, timestamp: null }
  );
  const [monitoringHistory, setMonitoringHistory] = useState(() =>
    MOBILE_ENV.DATA_MODE === 'mock' ? generateSeedHistory(6, HISTORY_CONFIG.INTERVAL_MS) : []
  );
  const [nextHistorySyncAt, setNextHistorySyncAt] = useState(
    () => Date.now() + HISTORY_CONFIG.INTERVAL_MS
  );
  const [devices, setDevices] = useState(INITIAL_DEVICES);

  const telemetryRef = useRef(telemetry);
  telemetryRef.current = telemetry;

  // INF1203: Điều khiển từ xa chỉ khi được phép và an toàn
  const [remoteControlUnlocked, setRemoteControlUnlocked] = useState(false);

  const [cameraMode, setCameraMode] = useState('pest_detection'); // 'monitoring' | 'pest_detection'
  const [isScanningPest, setIsScanningPest] = useState(false);
  const [latestScan, setLatestScan] = useState(null);

  const [alerts, setAlerts] = useState([]);

  const devicesRef = useRef(devices);
  devicesRef.current = devices;

  const fuzzyResult = useMemo(
    () =>
      computeFuzzyControl({
        temperature: telemetry.temperature,
        soilMoisture: telemetry.soilMoisture,
        lightLux: telemetry.lightLux,
        airHumidity: telemetry.airHumidity,
      }),
    [telemetry]
  );

  // Live telemetry loop (Mock or REST JSON polling + WebSocket in API mode)
  useEffect(() => {
    if (dataMode === 'api') {
      const fetchOnce = async () => {
        try {
          const res = await fetch(
            `${apiBaseUrl}/sensors/readings?device_code=${encodeURIComponent(
              MOBILE_ENV.DEVICE_CODE
            )}&limit=1`
          );
          if (res.ok) {
            const rows = await res.json();
            if (Array.isArray(rows) && rows.length > 0) {
              const raw = rows[0];
              setTelemetry({
                temperature: raw.temperature !== null ? Number(raw.temperature) : null,
                airHumidity: raw.air_humidity !== null ? Number(raw.air_humidity) : null,
                soilMoisture: raw.soil_moisture !== null ? Number(raw.soil_moisture) : null,
                lightLux: raw.light_intensity !== null ? Number(raw.light_intensity) : null,
                timestamp: raw.recorded_at || raw.server_time || new Date().toISOString(),
              });
            }
          }
        } catch {
          // Keep last telemetry if offline
        }

        try {
          const alertRes = await fetch(
            `${apiBaseUrl}/alerts?device_code=${encodeURIComponent(
              MOBILE_ENV.DEVICE_CODE
            )}&limit=30`
          );
          if (alertRes.ok) {
            const feed = await alertRes.json();
            const incoming = [
              ...(Array.isArray(feed.active_alerts) ? feed.active_alerts : []),
              ...(Array.isArray(feed.history) ? feed.history : []),
            ];
            if (incoming.length > 0) {
              setAlerts((prev) => {
                const seen = new Set();
                const merged = [];
                for (const item of incoming) {
                  const id = item.id || `alert-${item.event_type}-${item.created_at}`;
                  if (seen.has(id)) continue;
                  seen.add(id);
                  merged.push({
                    id,
                    timestamp: item.created_at || feed.server_time || new Date().toISOString(),
                    level: item.severity || 'info',
                    title: item.title || item.status_label || 'Cảnh báo',
                    message: item.message || '',
                    read: false,
                  });
                }
                for (const old of prev) {
                  if (!seen.has(old.id) && merged.length < 50) merged.push(old);
                }
                return merged.slice(0, 50);
              });
            }
          }
        } catch {
          // ignore
        }
      };

      // Load initial history from Backend
      fetch(
        `${apiBaseUrl}/sensors/readings?device_code=${encodeURIComponent(
          MOBILE_ENV.DEVICE_CODE
        )}&limit=${HISTORY_CONFIG.MAX_ENTRIES}`
      )
        .then((r) => (r.ok ? r.json() : []))
        .then((rows) => {
          if (Array.isArray(rows) && rows.length > 0) {
            setMonitoringHistory(
              [...rows].reverse().map((raw) => ({
                temperature: raw.temperature !== null ? Number(raw.temperature) : null,
                airHumidity: raw.air_humidity !== null ? Number(raw.air_humidity) : null,
                soilMoisture: raw.soil_moisture !== null ? Number(raw.soil_moisture) : null,
                lightLux: raw.light_intensity !== null ? Number(raw.light_intensity) : null,
                timestamp: raw.recorded_at || raw.server_time || new Date().toISOString(),
              }))
            );
          }
        })
        .catch(() => {});

      fetchOnce();
      const interval = setInterval(fetchOnce, 3000);

      // Realtime WebSocket sync for actuator_status & telemetry
      let ws = null;
      let reconnectTimer = null;
      let cancelled = false;
      const wsUrl = apiBaseUrl
        .replace(/^http/i, 'ws')
        .replace(/\/api\/v1\/?$/i, '/ws/dashboard');

      const connectWs = () => {
        if (cancelled) return;
        try {
          ws = new WebSocket(wsUrl);
          ws.onmessage = (event) => {
            try {
              const msg = JSON.parse(event.data);
              if (msg.event === 'telemetry' && msg.data) {
                const raw = msg.data;
                if (raw.device_code && raw.device_code !== MOBILE_ENV.DEVICE_CODE) return;
                setTelemetry({
                  temperature: raw.temperature !== null ? Number(raw.temperature) : null,
                  airHumidity: raw.air_humidity !== null ? Number(raw.air_humidity) : null,
                  soilMoisture: raw.soil_moisture !== null ? Number(raw.soil_moisture) : null,
                  lightLux: raw.light_intensity !== null ? Number(raw.light_intensity) : null,
                  timestamp: raw.recorded_at || raw.server_time || new Date().toISOString(),
                });
              } else if (msg.event === 'actuator_status' && msg.data) {
                const st = msg.data;
                if (st.device_code && st.device_code !== MOBILE_ENV.DEVICE_CODE) return;
                const backendMode =
                  st.care_mode === 'auto_ai' ? 'auto' : st.care_mode === 'manual' ? 'manual' : null;
                const mapKey = {
                  'pump-01': st.pump_1,
                  'spray-01': st.pump_2,
                  'fan-01': st.fan,
                  'servo-01': st.servo,
                };
                setDevices((prev) =>
                  prev.map((d) => {
                    const item = mapKey[d.id];
                    if (!item || d.safetyLock) return d;
                    return {
                      ...d,
                      isOn: Boolean(item.is_on),
                      powerPercent: Number(item.intensity ?? 0),
                      mode: backendMode || (item.source === 'ai_auto' ? 'auto' : 'manual'),
                    };
                  })
                );
              }
            } catch {
              // ignore parse error
            }
          };
          ws.onclose = () => {
            if (!cancelled) reconnectTimer = setTimeout(connectWs, 3000);
          };
        } catch {
          if (!cancelled) reconnectTimer = setTimeout(connectWs, 3000);
        }
      };

      connectWs();

      return () => {
        cancelled = true;
        clearInterval(interval);
        if (reconnectTimer) clearTimeout(reconnectTimer);
        if (ws) ws.close();
      };
    }

    const interval = setInterval(() => {
      setTelemetry((prev) => simulateNextTelemetry(prev, devicesRef.current));
    }, 3000);

    return () => clearInterval(interval);
  }, [dataMode, apiBaseUrl]);

  // Apply local Auto Fuzzy outputs only in mock mode (in api mode, Backend is single source of truth)
  useEffect(() => {
    if (dataMode === 'api') return;
    setDevices((prev) =>
      prev.map((dev) => {
        if (dev.mode !== 'auto' || dev.safetyLock) return dev;
        const target = fuzzyResult.outputs[dev.type];
        if (!target) return dev;
        if (dev.isOn === target.shouldRun && dev.powerPercent === target.powerPercent) {
          return dev;
        }
        return {
          ...dev,
          isOn: target.shouldRun,
          powerPercent: target.shouldRun ? target.powerPercent : 0,
        };
      })
    );
  }, [fuzzyResult, dataMode]);

  // Scheduled history snapshot every 5 minutes, reset after 50 records
  const appendHistorySnapshot = () => {
    const snap = {
      ...telemetryRef.current,
      timestamp: new Date().toISOString(),
    };
    setMonitoringHistory((prev) =>
      prev.length >= HISTORY_CONFIG.MAX_ENTRIES ? [snap] : [...prev, snap]
    );
    setNextHistorySyncAt(Date.now() + HISTORY_CONFIG.INTERVAL_MS);
  };

  useEffect(() => {
    const historyTimer = setInterval(() => {
      appendHistorySnapshot();
    }, HISTORY_CONFIG.INTERVAL_MS);

    return () => clearInterval(historyTimer);
  }, []);

  const clearMonitoringHistory = () => setMonitoringHistory([]);

  const addAlert = (alert) => {
    setAlerts((prev) => {
      const entry = {
        id: `ma-${Date.now()}`,
        timestamp: new Date().toISOString(),
        acknowledged: false,
        ...alert,
      };
      if (prev.length >= HISTORY_CONFIG.MAX_ENTRIES) {
        return [entry];
      }
      return [entry, ...prev];
    });
  };

  const mapActuatorKey = (deviceId) => {
    if (deviceId === 'pump-01') return 'pump_1';
    if (deviceId === 'spray-01') return 'pump_2';
    if (deviceId === 'fan-01') return 'fan';
    if (deviceId === 'servo-01') return 'servo';
    return deviceId;
  };

  const sendControlApi = (deviceId, body) => {
    if (dataMode !== 'api') return;
    fetch(`${apiBaseUrl}/actions/control`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        device_code: MOBILE_ENV.DEVICE_CODE,
        delay_sec: 0,
        ...body,
      }),
    }).catch(() => {});
  };

  const toggleDevicePower = (deviceId) => {
    if (!remoteControlUnlocked) return false;
    setDevices((prev) =>
      prev.map((d) => {
        if (d.id !== deviceId || d.safetyLock) return d;
        const nextOn = !d.isOn;
        const key = mapActuatorKey(deviceId);
        sendControlApi(deviceId, {
          [key]: { action: nextOn ? 'on' : 'off', intensity: nextOn ? 75 : 0 },
          mode: 'manual',
          reason: `Mobile ${nextOn ? 'bật' : 'tắt'} ${d.name}`,
        });
        return {
          ...d,
          mode: 'manual',
          isOn: nextOn,
          powerPercent: nextOn ? 75 : 0,
        };
      })
    );
    return true;
  };

  const toggleDeviceMode = (deviceId) => {
    if (!remoteControlUnlocked) return false;
    setDevices((prev) =>
      prev.map((d) => {
        if (d.id !== deviceId) return d;
        const nextMode = d.mode === 'auto' ? 'manual' : 'auto';
        if (dataMode === 'api') {
          fetch(`${apiBaseUrl}/actions/mode`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              device_code: MOBILE_ENV.DEVICE_CODE,
              mode: nextMode,
              reason: `Mobile chuyển ${d.name} sang ${nextMode.toUpperCase()}`,
            }),
          }).catch(() => {});
        }
        return { ...d, mode: nextMode };
      })
    );
    return true;
  };

  const emergencyStopAll = () => {
    if (dataMode === 'api') {
      fetch(`${apiBaseUrl}/actions/emergency-stop`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          device_code: MOBILE_ENV.DEVICE_CODE,
          lock_manual: true,
          reason: 'E-STOP KHẨN CẤP từ Mobile App',
        }),
      }).catch(() => {});
    }
    setDevices((prev) =>
      prev.map((d) => ({
        ...d,
        mode: 'manual',
        isOn: false,
        powerPercent: 0,
        safetyLock: true,
      }))
    );
    addAlert({
      level: 'critical',
      source: 'Mobile Safety E-STOP',
      message: 'Đã kích hoạt dừng khẩn cấp E-STOP từ ứng dụng Mobile!',
    });
  };

  const resetSafetyLock = () => {
    if (!remoteControlUnlocked) return false;
    setDevices((prev) => prev.map((d) => ({ ...d, safetyLock: false })));
    addAlert({
      level: 'info',
      source: 'Mobile Safety',
      message: 'Đã mở khóa an toàn E-STOP.',
    });
    return true;
  };

  const runPestScan = async (scenarioId = null) => {
    setIsScanningPest(true);
    try {
      const result = await detectPestMobile({
        scenarioId,
        mode: dataMode,
        apiUrl: MOBILE_ENV.AI_INFERENCE_URL,
      });
      setLatestScan(result);
      if (result.pest.id !== 'healthy') {
        addAlert({
          level: result.pest.severity === 'critical' ? 'critical' : 'warning',
          source: 'Mobile AI Vision',
          message: `Phát hiện ${result.pest.name} (${result.confidence}%). ${result.pest.treatment}`,
        });
      }
    } finally {
      setIsScanningPest(false);
    }
  };

  const acknowledgeAlert = (id) => {
    setAlerts((prev) =>
      prev.map((a) => (a.id === id ? { ...a, acknowledged: true } : a))
    );
  };

  const unreadAlertsCount = useMemo(
    () => alerts.filter((a) => !a.acknowledged).length,
    [alerts]
  );

  return (
    <MobileGardenContext.Provider
      value={{
        themeMode,
        setThemeMode,
        colors,
        dataMode,
        setDataMode,
        apiBaseUrl,
        setApiBaseUrl,
        cameraStreamUrl,
        setCameraStreamUrl,
        telemetry,
        monitoringHistory,
        nextHistorySyncAt,
        recordHistoryNow: appendHistorySnapshot,
        clearMonitoringHistory,
        devices,
        fuzzyResult,
        remoteControlUnlocked,
        setRemoteControlUnlocked,
        toggleDevicePower,
        toggleDeviceMode,
        emergencyStopAll,
        resetSafetyLock,
        cameraMode,
        setCameraMode,
        isScanningPest,
        latestScan,
        runPestScan,
        alerts,
        unreadAlertsCount,
        acknowledgeAlert,
      }}
    >
      {children}
    </MobileGardenContext.Provider>
  );
}

export function useMobileGarden() {
  const ctx = useContext(MobileGardenContext);
  if (!ctx) throw new Error('useMobileGarden must be used inside MobileGardenProvider');
  return ctx;
}
