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

  // Timestamp (ms) until which SSE should not overwrite a device's optimistic manual state
  // (prevents flickering back to STOP during the 3s backend safety delay).
  const manualPendingUntilRef = useRef({});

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
      const now = Date.now();
      const backendCareMode =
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
          // Skip overwriting during the short window after a manual click (3s delay / mode switch)
          const pendingUntil = manualPendingUntilRef.current[d.id] || 0;
          if (now < pendingUntil) {
            return d;
          }
          return {
            ...d,
            isOn: Boolean(item.is_on),
            powerPercent: Number(item.intensity ?? 0),
            mode: backendCareMode || (item.source === 'ai_auto' ? 'auto' : 'manual'),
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

    // Initial snapshot from GET /api/v1/alerts & GET /api/v1/sensors/readings
    fetch(
      `${endpoints.apiBaseUrl}/alerts?device_code=${encodeURIComponent(
        HMI_ENV.DEVICE_CODE
      )}&limit=30`
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => applyAlertFeed(data))
      .catch(() => {});

    fetch(
      `${endpoints.apiBaseUrl}/sensors/readings?device_code=${encodeURIComponent(
        HMI_ENV.DEVICE_CODE
      )}&limit=1`
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((rows) => {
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
      })
      .catch(() => {});

    // Use a single WebSocket (/ws/dashboard) instead of 3 EventSource SSE streams
    // to avoid exhausting the browser's 6 concurrent HTTP/1.1 connections per origin limit
    // (which was blocking POST /actions/control requests from ever leaving the browser).
    let ws = null;
    let reconnectTimer = null;
    let cancelled = false;

    const connectWs = () => {
      if (cancelled) return;
      try {
        ws = new WebSocket(endpoints.wsUrl);
        ws.onopen = () => {
          if (!cancelled) setLinkStatus('connected');
        };
        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data);
            if (msg.event === 'telemetry' && msg.data) {
              const raw = msg.data;
              if (raw.device_code && raw.device_code !== HMI_ENV.DEVICE_CODE) return;
              setTelemetry({
                temperature: raw.temperature !== null ? Number(raw.temperature) : null,
                airHumidity: raw.air_humidity !== null ? Number(raw.air_humidity) : null,
                soilMoisture: raw.soil_moisture !== null ? Number(raw.soil_moisture) : null,
                lightLux: raw.light_intensity !== null ? Number(raw.light_intensity) : null,
                timestamp: raw.recorded_at || raw.server_time || new Date().toISOString(),
              });
              setLinkStatus('connected');
            } else if (msg.event === 'actuator_status' && msg.data) {
              if (msg.data.device_code && msg.data.device_code !== HMI_ENV.DEVICE_CODE) return;
              applyActuatorStatus(msg.data);
            } else if (msg.event === 'alert' && msg.data) {
              if (msg.data.device_code && msg.data.device_code !== HMI_ENV.DEVICE_CODE) return;
              applyAlertFeed(msg.data);
            }
          } catch {
            // ignore parse error
          }
        };
        ws.onerror = () => {
          if (!cancelled) setLinkStatus('offline');
        };
        ws.onclose = () => {
          if (!cancelled) {
            setLinkStatus('offline');
            reconnectTimer = setTimeout(connectWs, 3000);
          }
        };
      } catch {
        if (!cancelled) {
          setLinkStatus('offline');
          reconnectTimer = setTimeout(connectWs, 3000);
        }
      }
    };

    connectWs();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, [connectionMode, endpoints.localControllerUrl, endpoints.apiBaseUrl, endpoints.wsUrl]);

  // Apply local Auto Fuzzy outputs only in local_sim / local_controller mode.
  // In backend_api mode, the Backend is the single source of truth via /actions/status SSE
  // (avoids UI fighting with SSE and toggling ON/OFF endlessly).
  useEffect(() => {
    if (connectionMode === 'backend_api') return;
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
  }, [fuzzyResult, connectionMode]);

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

    // Backend API: POST /api/v1/actions/control (fan, pump_1, pump_2, servo)
    const fieldMap = { 'pump-01': 'pump_1', 'spray-01': 'pump_2', 'fan-01': 'fan', 'servo-01': 'servo' };
    const targetField = fieldMap[deviceId];
    if (!targetField) return;

    if (payload.action === 'set_power') {
      const intensity = payload.isOn ? Math.max(1, Number(payload.powerPercent ?? 100)) : 0;
      try {
        const res = await fetch(`${endpoints.apiBaseUrl}/actions/control`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            device_code: HMI_ENV.DEVICE_CODE,
            mode: 'manual',
            delay_sec: 0,
            [targetField]: {
              action: payload.isOn ? 'on' : 'off',
              ...(payload.isOn ? { intensity } : {}),
            },
            reason: `Điều khiển thủ công từ Web HMI (${intensity}%)`,
          }),
        });
        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          pushLog('critical', 'HMI Lỗi', `Backend từ chối lệnh ${targetField} (HTTP ${res.status}): ${errText}`);
          setDevices((prev) =>
            prev.map((d) =>
              d.id === deviceId ? { ...d, lastActionBy: `Lỗi HTTP ${res.status}` } : d
            )
          );
          return;
        }
        const respData = await res.json().catch(() => null);
        if (respData?.status) {
          const st = respData.status;
          const mapKey = { 'pump-01': st.pump_1, 'spray-01': st.pump_2, 'fan-01': st.fan, 'servo-01': st.servo };
          const item = mapKey[deviceId];
          if (item) {
            setDevices((prev) =>
              prev.map((d) =>
                d.id === deviceId
                  ? {
                      ...d,
                      isOn: Boolean(item.is_on),
                      powerPercent: Number(item.intensity ?? 0),
                      mode: st.care_mode === 'auto_ai' ? 'auto' : 'manual',
                      lastActionBy: `BE OK (${payload.isOn ? 'ON' : 'OFF'} ${Number(item.intensity ?? 0)}%)`,
                    }
                  : { ...d, mode: st.care_mode === 'auto_ai' ? 'auto' : 'manual' }
              )
            );
          }
        }
      } catch (err) {
        pushLog('warning', 'HMI Link', `Không gửi được lệnh ${targetField} tới Backend: ${err?.message || ''}`);
        setDevices((prev) =>
          prev.map((d) =>
            d.id === deviceId ? { ...d, lastActionBy: 'Lỗi kết nối BE' } : d
          )
        );
      }
    }
  };

  const startDevice = (deviceId) => {
    const dev = devices.find((d) => d.id === deviceId);
    if (!dev || dev.safetyLock) return;
    const nextPower = dev.powerPercent > 0 ? dev.powerPercent : 80;
    manualPendingUntilRef.current[deviceId] = Date.now() + 4500;
    setDevices((prev) =>
      prev.map((d) =>
        d.id === deviceId
          ? { ...d, mode: 'manual', isOn: true, powerPercent: nextPower, lastActionBy: 'HMI START (Manual)' }
          : { ...d, mode: 'manual' }
      )
    );
    pushLog('info', 'HMI Vận hành', `START ${dev.name} (${nextPower}%) ở chế độ MANUAL.`);
    dispatchCommand(deviceId, { action: 'set_power', isOn: true, powerPercent: nextPower });
  };

  const stopDevice = (deviceId) => {
    const dev = devices.find((d) => d.id === deviceId);
    if (!dev) return;
    manualPendingUntilRef.current[deviceId] = Date.now() + 4500;
    setDevices((prev) =>
      prev.map((d) =>
        d.id === deviceId
          ? { ...d, mode: 'manual', isOn: false, powerPercent: 0, lastActionBy: 'HMI STOP (Manual)' }
          : { ...d, mode: 'manual' }
      )
    );
    pushLog('info', 'HMI Vận hành', `STOP ${dev.name}.`);
    dispatchCommand(deviceId, { action: 'set_power', isOn: false, powerPercent: 0 });
  };

  const setDeviceMode = (deviceId, targetMode) => {
    const dev = devices.find((d) => d.id === deviceId);
    if (!dev) return;
    const lockUntil = Date.now() + 5000;
    devicesRef.current.forEach((d) => {
      manualPendingUntilRef.current[d.id] = lockUntil;
    });
    setDevices((prev) =>
      prev.map((d) => ({
        ...d,
        mode: targetMode,
        ...(d.id === deviceId ? { lastActionBy: `Chuyển ${targetMode.toUpperCase()} (HMI)` } : {}),
      }))
    );
    pushLog('info', 'HMI Mode', `Chuyển hệ thống sang chế độ ${targetMode.toUpperCase()}.`);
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
    manualPendingUntilRef.current[deviceId] = Date.now() + 4500;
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
          : { ...d, mode: 'manual' }
      )
    );
    dispatchCommand(deviceId, { action: 'set_power', isOn: clamped > 0, powerPercent: clamped });
  };

  const setAllDevicesMode = (targetMode) => {
    const lockUntil = Date.now() + 5000;
    devicesRef.current.forEach((d) => {
      manualPendingUntilRef.current[d.id] = lockUntil;
    });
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
