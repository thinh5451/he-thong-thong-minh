import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_THRESHOLDS,
  HMI_ENV,
  INITIAL_ACTUATORS,
} from '@/config/hmiDefaults';
import { computeFuzzyControl } from '@/utils/fuzzyEngine';

const HmiContext = createContext(null);

function jitter(val, delta, min, max, dec = 1) {
  const next = val + (Math.random() * 2 - 1) * delta;
  return Number(Math.max(min, Math.min(max, next)).toFixed(dec));
}

export function HmiProvider({ children }) {
  const [theme, setTheme] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('agrisense-hmi-theme') || 'dark';
    }
    return 'dark';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
      root.style.colorScheme = 'dark';
    } else {
      root.classList.remove('dark');
      root.style.colorScheme = 'light';
    }
    localStorage.setItem('agrisense-hmi-theme', theme);
  }, [theme]);

  // Connection mode: 'local_sim' | 'local_controller' | 'backend_api'
  const [connectionMode, setConnectionMode] = useState(HMI_ENV.MODE);
  const [endpoints, setEndpoints] = useState({
    localControllerUrl: HMI_ENV.LOCAL_CONTROLLER_URL,
    apiBaseUrl: HMI_ENV.API_BASE_URL,
    wsUrl: HMI_ENV.WS_URL,
  });
  const [linkStatus, setLinkStatus] = useState('local_ready'); // 'local_ready' | 'connected' | 'offline'

  const [telemetry, setTelemetry] = useState(() =>
    HMI_ENV.MODE === 'local_sim'
      ? {
          temperature: 24.8,
          airHumidity: 70.5,
          soilMoisture: 66.2,
          lightLux: 13800,
          timestamp: new Date().toISOString(),
        }
      : {
          temperature: null,
          airHumidity: null,
          soilMoisture: null,
          lightLux: null,
          timestamp: null,
        }
  );

  const [thresholds, setThresholds] = useState(DEFAULT_THRESHOLDS);
  const [devices, setDevices] = useState(INITIAL_ACTUATORS);
  const [alarms, setAlarms] = useState([]);
  const [activeAlerts, setActiveAlerts] = useState([]);
  const [alertCounts, setAlertCounts] = useState({
    critical: 0,
    warning: 0,
    info: 0,
    total_active: 0,
  });

  const devicesRef = useRef(devices);
  devicesRef.current = devices;

  const pushLog = (level, source, message) => {
    setAlarms((prev) => [
      {
        id: `hmi-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        timestamp: new Date().toISOString(),
        level,
        source,
        message,
      },
      ...prev.slice(0, 49),
    ]);
  };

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

  // Live sensor simulation or Local/API polling
  useEffect(() => {
    if (connectionMode === 'local_sim') {
      setLinkStatus('local_ready');
      const timer = setInterval(() => {
        setTelemetry((prev) => {
          const devs = devicesRef.current;
          const pump = devs.find((d) => d.type === 'pump');
          const fan = devs.find((d) => d.type === 'fan');
          const light = devs.find((d) => d.type === 'light');
          const spray = devs.find((d) => d.type === 'spray');

          return {
            temperature: jitter(
              prev.temperature + (fan?.isOn ? -0.25 : 0.12) + (spray?.isOn ? -0.15 : 0),
              0.22,
              15,
              40,
              1
            ),
            airHumidity: jitter(
              prev.airHumidity + (spray?.isOn ? 0.9 : 0) + (fan?.isOn ? -0.4 : 0.2),
              0.7,
              30,
              95,
              1
            ),
            soilMoisture: jitter(
              prev.soilMoisture + (pump?.isOn ? 1.3 : -0.3),
              0.4,
              18,
              95,
              1
            ),
            lightLux: jitter(
              prev.lightLux + (light?.isOn ? 40 : 0),
              420,
              500,
              35000,
              0
            ),
            timestamp: new Date().toISOString(),
          };
        });
      }, 2500);
      return () => clearInterval(timer);
    }

    // Local Controller LAN polling
    if (connectionMode === 'local_controller') {
      let cancelled = false;
      const poll = async () => {
        try {
          const res = await fetch(`${endpoints.localControllerUrl}/telemetry`, {
            signal: AbortSignal.timeout(4000),
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const raw = await res.json();
          if (!cancelled) {
            setTelemetry({
              temperature: Number(raw.temperature ?? 0),
              airHumidity: Number(raw.air_humidity ?? raw.airHumidity ?? 0),
              soilMoisture: Number(raw.soil_moisture ?? raw.soilMoisture ?? 0),
              lightLux: Number(raw.light_intensity ?? raw.lightLux ?? 0),
              timestamp: raw.recorded_at || raw.server_time || new Date().toISOString(),
            });
            setLinkStatus('connected');
          }
        } catch {
          if (!cancelled) setLinkStatus('offline');
        }
      };
      poll();
      const timer = setInterval(poll, 3000);
      return () => {
        cancelled = true;
        clearInterval(timer);
      };
    }

    // Backend API: SSE /sensors/realtime + SSE /actions/status
    const applyActuatorStatus = (st) => {
      if (!st) return;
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
            mode: item.source === 'ai_auto' ? 'auto' : d.mode,
            lastActionBy: item.source || 'Backend',
          };
        })
      );
    };

    const applyAlertFeed = (feed) => {
      if (!feed) return;
      if (Array.isArray(feed.active_alerts)) {
        setActiveAlerts(feed.active_alerts);
      }
      if (feed.counts) {
        setAlertCounts(feed.counts);
      }
      const incoming = [
        ...(Array.isArray(feed.active_alerts) ? feed.active_alerts : []),
        ...(Array.isArray(feed.history) ? feed.history : []),
      ];
      if (incoming.length > 0) {
        setAlarms((prev) => {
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
              source: item.status_label || item.event_type || 'Backend Alert',
              message: item.message || item.title || '',
            });
          }
          for (const old of prev) {
            if (!seen.has(old.id) && merged.length < 50) {
              merged.push(old);
            }
          }
          return merged.slice(0, 50);
        });
      }
    };

    // Initial snapshot from GET /api/v1/alerts
    fetch(
      `${endpoints.apiBaseUrl}/alerts?device_code=${encodeURIComponent(
        HMI_ENV.DEVICE_CODE
      )}&limit=30`
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => applyAlertFeed(data))
      .catch(() => {});

    // Realtime SSE stream from GET /api/v1/alerts/stream
    const alertEs = new EventSource(
      `${endpoints.apiBaseUrl}/alerts/stream?device_code=${encodeURIComponent(
        HMI_ENV.DEVICE_CODE
      )}`
    );
    alertEs.addEventListener('alert', (e) => {
      try {
        applyAlertFeed(JSON.parse(e.data));
      } catch {
        // ignore parse error
      }
    });

    const sensorEs = new EventSource(
      `${endpoints.apiBaseUrl}/sensors/realtime?device_code=${encodeURIComponent(
        HMI_ENV.DEVICE_CODE
      )}`
    );
    sensorEs.addEventListener('environment', (e) => {
      try {
        const raw = JSON.parse(e.data);
        setTelemetry({
          temperature: raw.temperature !== null ? Number(raw.temperature) : null,
          airHumidity: raw.air_humidity !== null ? Number(raw.air_humidity) : null,
          soilMoisture: raw.soil_moisture !== null ? Number(raw.soil_moisture) : null,
          lightLux: raw.light_intensity !== null ? Number(raw.light_intensity) : null,
          timestamp: raw.recorded_at || raw.server_time || new Date().toISOString(),
        });
        setLinkStatus('connected');
      } catch {
        // ignore parse error
      }
    });
    sensorEs.onerror = () => setLinkStatus('offline');

    const statusEs = new EventSource(
      `${endpoints.apiBaseUrl}/actions/status?device_code=${encodeURIComponent(
        HMI_ENV.DEVICE_CODE
      )}`
    );
    statusEs.addEventListener('actuator_status', (e) => {
      try {
        applyActuatorStatus(JSON.parse(e.data));
      } catch {
        // ignore parse error
      }
    });

    return () => {
      sensorEs.close();
      statusEs.close();
      alertEs.close();
    };
  }, [connectionMode, endpoints.localControllerUrl, endpoints.apiBaseUrl]);

  // Apply Auto Fuzzy outputs to devices in 'auto' mode (blocked if E-STOP safetyLock is active)
  useEffect(() => {
    setDevices((prev) =>
      prev.map((dev) => {
        if (dev.mode !== 'auto' || dev.safetyLock) return dev;
        const out = fuzzyResult.outputs[dev.type];
        if (!out) return dev;
        if (dev.isOn === out.shouldRun && dev.powerPercent === out.powerPercent) return dev;
        return {
          ...dev,
          isOn: out.shouldRun,
          powerPercent: out.shouldRun ? out.powerPercent : 0,
          lastActionBy: 'AI Fuzzy Engine',
        };
      })
    );
  }, [fuzzyResult]);

  const dispatchCommand = async (deviceId, payload) => {
    if (connectionMode === 'local_sim') return;
    if (connectionMode === 'local_controller') {
      try {
        await fetch(`${endpoints.localControllerUrl}/devices/${deviceId}/command`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
      } catch {
        pushLog('warning', 'HMI Link', `Không gửi được lệnh tới ${deviceId} qua mạng.`);
      }
      return;
    }

    // Backend API: POST /api/v1/actions/control (fan, pump_1, pump_2)
    const fieldMap = { 'pump-01': 'pump_1', 'spray-01': 'pump_2', 'fan-01': 'fan' };
    const targetField = fieldMap[deviceId];
    if (!targetField) return;

    if (payload.action === 'set_power') {
      const intensity = payload.isOn ? Math.max(1, Number(payload.powerPercent ?? 100)) : 0;
      try {
        await fetch(`${endpoints.apiBaseUrl}/actions/control`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            device_code: HMI_ENV.DEVICE_CODE,
            [targetField]: {
              action: payload.isOn ? 'on' : 'off',
              ...(payload.isOn ? { intensity } : {}),
            },
            reason: `Điều khiển từ Web HMI (${intensity}%)`,
          }),
        });
      } catch {
        pushLog('warning', 'HMI Link', `Không gửi được lệnh ${targetField} tới Backend.`);
      }
    }
  };

  const startDevice = (deviceId) => {
    const dev = devices.find((d) => d.id === deviceId);
    if (!dev || dev.safetyLock) return;
    const nextPower = dev.powerPercent > 0 ? dev.powerPercent : 80;
    setDevices((prev) =>
      prev.map((d) =>
        d.id === deviceId
          ? { ...d, mode: 'manual', isOn: true, powerPercent: nextPower, lastActionBy: 'HMI START (Manual)' }
          : d
      )
    );
    pushLog('info', 'HMI Vận hành', `START ${dev.name} (${nextPower}%) ở chế độ MANUAL.`);
    dispatchCommand(deviceId, { action: 'set_power', isOn: true, powerPercent: nextPower });
  };

  const stopDevice = (deviceId) => {
    const dev = devices.find((d) => d.id === deviceId);
    if (!dev) return;
    setDevices((prev) =>
      prev.map((d) =>
        d.id === deviceId
          ? { ...d, mode: 'manual', isOn: false, powerPercent: 0, lastActionBy: 'HMI STOP (Manual)' }
          : d
      )
    );
    pushLog('info', 'HMI Vận hành', `STOP ${dev.name}.`);
    dispatchCommand(deviceId, { action: 'set_power', isOn: false, powerPercent: 0 });
  };

  const setDeviceMode = (deviceId, targetMode) => {
    const dev = devices.find((d) => d.id === deviceId);
    if (!dev) return;
    setDevices((prev) =>
      prev.map((d) =>
        d.id === deviceId
          ? { ...d, mode: targetMode, lastActionBy: `Chuyển ${targetMode.toUpperCase()} (HMI)` }
          : d
      )
    );
    pushLog('info', 'HMI Mode', `${dev.name} chuyển sang chế độ ${targetMode.toUpperCase()}.`);
    if (connectionMode === 'backend_api') {
      fetch(`${endpoints.apiBaseUrl}/actions/mode`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          device_code: HMI_ENV.DEVICE_CODE,
          mode: targetMode,
          reason: `${dev.name} chuyển sang ${targetMode.toUpperCase()} từ HMI`,
        }),
      }).catch(() => {});
    } else {
      dispatchCommand(deviceId, { action: 'set_mode', mode: targetMode });
    }
  };

  const setDevicePower = (deviceId, percent) => {
    const clamped = Math.max(0, Math.min(100, Number(percent) || 0));
    const dev = devices.find((d) => d.id === deviceId);
    if (!dev || dev.safetyLock) return;
    setDevices((prev) =>
      prev.map((d) =>
        d.id === deviceId
          ? {
              ...d,
              mode: 'manual',
              isOn: clamped > 0,
              powerPercent: clamped,
              lastActionBy: 'Điều chỉnh PWM (HMI)',
            }
          : d
      )
    );
    dispatchCommand(deviceId, { action: 'set_power', isOn: clamped > 0, powerPercent: clamped });
  };

  const setAllDevicesMode = (targetMode) => {
    setDevices((prev) =>
      prev.map((d) => ({
        ...d,
        mode: targetMode,
        lastActionBy: `Master ${targetMode.toUpperCase()} (HMI)`,
      }))
    );
    pushLog('info', 'HMI Master', `Chuyển toàn bộ thiết bị sang ${targetMode.toUpperCase()}.`);
    if (connectionMode === 'backend_api') {
      fetch(`${endpoints.apiBaseUrl}/actions/mode`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          device_code: HMI_ENV.DEVICE_CODE,
          mode: targetMode,
          reason: `Người dùng chọn ALL ${targetMode.toUpperCase()} trên Web HMI`,
        }),
      }).catch(() => {});
    }
  };

  const triggerEmergencyStop = () => {
    setDevices((prev) =>
      prev.map((d) => ({
        ...d,
        mode: 'manual',
        isOn: false,
        powerPercent: 0,
        safetyLock: true,
        lastActionBy: 'E-STOP KHẨN CẤP',
      }))
    );
    pushLog(
      'critical',
      'HMI E-STOP',
      'ĐÃ KÍCH HOẠT E-STOP! Ngắt toàn bộ rơ-le & khóa lệnh điều khiển.'
    );
  };

  const resetEmergencyStop = () => {
    setDevices((prev) =>
      prev.map((d) => ({
        ...d,
        safetyLock: false,
        lastActionBy: 'Reset E-STOP',
      }))
    );
    pushLog('info', 'HMI Safety', 'Đã mở khóa an toàn E-STOP. Hệ thống sẵn sàng vận hành.');
  };

  const updateThreshold = (sensorKey, nextVal) => {
    setThresholds((prev) => ({
      ...prev,
      [sensorKey]: { ...prev[sensorKey], ...nextVal },
    }));
    pushLog(
      'info',
      'Cấu hình ngưỡng HMI',
      `Đã lưu ngưỡng ${sensorKey}: Min ${nextVal.min} · Chuẩn ${nextVal.optimalMin}–${nextVal.optimalMax} · Max ${nextVal.max}.`
    );
  };

  return (
    <HmiContext.Provider
      value={{
        theme,
        setTheme,
        connectionMode,
        setConnectionMode,
        endpoints,
        setEndpoints,
        linkStatus,
        telemetry,
        thresholds,
        updateThreshold,
        devices,
        fuzzyResult,
        alarms,
        activeAlerts,
        alertCounts,
        clearAlarms: () => setAlarms([]),
        startDevice,
        stopDevice,
        setDeviceMode,
        setDevicePower,
        setAllDevicesMode,
        triggerEmergencyStop,
        resetEmergencyStop,
      }}
    >
      {children}
    </HmiContext.Provider>
  );
}

export function useHmi() {
  const ctx = useContext(HmiContext);
  if (!ctx) throw new Error('useHmi must be used inside HmiProvider');
  return ctx;
}
