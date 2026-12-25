import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_CAMERAS,
  DEFAULT_DEVICES,
  DEFAULT_THRESHOLDS,
  DEFAULT_ZONES,
  HISTORY_CONFIG,
} from '@/config/gardenDefaults';
import { ENV } from '@/config/env';
import { CAMERA_MODES } from '@/constants/pestCatalog';
import {
  generateSeedHistory,
  mapBackendTelemetry,
  simulateNextTelemetry,
  telemetryService,
} from '@/services/telemetryService';
import { aiService } from '@/services/aiService';
import { realtimeClient } from '@/services/realtimeClient';
import { httpClient } from '@/services/httpClient';
import { computeFuzzyControl } from '@/utils/fuzzyEngine';

const GardenContext = createContext(null);

export function GardenProvider({ children }) {
  const [theme, setTheme] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('agrisense-theme') || 'dark';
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
    localStorage.setItem('agrisense-theme', theme);
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  const [dataMode, setDataMode] = useState(ENV.DATA_MODE); // 'mock' | 'api'
  const [connectionStatus, setConnectionStatus] = useState(
    ENV.DATA_MODE === 'mock' ? 'simulated' : 'connecting'
  );
  const [apiConfig, setApiConfig] = useState({
    apiBaseUrl: ENV.API_BASE_URL,
    wsUrl: ENV.WS_URL,
    aiInferenceUrl: ENV.AI_INFERENCE_URL,
    defaultCameraUrl: ENV.DEFAULT_CAMERA_URL,
  });

  const [zones] = useState(DEFAULT_ZONES);
  const [activeZoneId, setActiveZoneId] = useState(DEFAULT_ZONES[0].id);
  const [thresholds, setThresholds] = useState(DEFAULT_THRESHOLDS);
  const [devices, setDevices] = useState(DEFAULT_DEVICES);
  const [cameras, setCameras] = useState(DEFAULT_CAMERAS);
  const [cameraMode, setCameraMode] = useState(CAMERA_MODES.PEST_DETECTION);

  // Live telemetry stream (no fake seed data in 'api' mode)
  const [liveSeriesByZone, setLiveSeriesByZone] = useState(() => ({
    'zone-cai-be-xanh':
      ENV.DATA_MODE === 'mock' ? generateSeedHistory('zone-cai-be-xanh', 16, 3000) : [],
  }));

  // Monitoring History Log (no fake seed data in 'api' mode)
  const [historyByZone, setHistoryByZone] = useState(() => ({
    'zone-cai-be-xanh':
      ENV.DATA_MODE === 'mock'
        ? generateSeedHistory('zone-cai-be-xanh', 8, HISTORY_CONFIG.INTERVAL_MS)
        : [],
  }));
  const [nextHistorySyncAt, setNextHistorySyncAt] = useState(
    () => Date.now() + HISTORY_CONFIG.INTERVAL_MS
  );

  // AI & Pest Detection state
  const [pestScans, setPestScans] = useState([]);
  const [isScanningPest, setIsScanningPest] = useState(false);

  // Alerts & AI logs
  const [alerts, setAlerts] = useState([]);

  const [aiDecisionLogs, setAiDecisionLogs] = useState([]);

  const devicesRef = useRef(devices);
  devicesRef.current = devices;

  const activeZone = useMemo(
    () => zones.find((z) => z.id === activeZoneId) || zones[0],
    [zones, activeZoneId]
  );

  const activeLiveSeries = liveSeriesByZone[activeZoneId] || [];
  const activeHistory = historyByZone[activeZoneId] || [];
  const currentTelemetry =
    activeLiveSeries[activeLiveSeries.length - 1] ||
    activeHistory[activeHistory.length - 1] || {
      zoneId: activeZoneId,
      temperature: null,
      airHumidity: null,
      soilMoisture: null,
      lightLux: null,
      timestamp: null,
    };

  const telemetryRef = useRef(currentTelemetry);
  telemetryRef.current = currentTelemetry;

  const activeCamera = useMemo(
    () => cameras.find((c) => c.zoneId === activeZoneId) || cameras[0],
    [cameras, activeZoneId]
  );

  // Live Fuzzy evaluation from active zone telemetry
  const fuzzyResult = useMemo(
    () =>
      computeFuzzyControl({
        temperature: currentTelemetry.temperature,
        soilMoisture: currentTelemetry.soilMoisture,
        lightLux: currentTelemetry.lightLux,
        airHumidity: currentTelemetry.airHumidity,
      }),
    [
      currentTelemetry.temperature,
      currentTelemetry.soilMoisture,
      currentTelemetry.lightLux,
      currentTelemetry.airHumidity,
    ]
  );

  const addAlert = (alert) => {
    setAlerts((prev) => {
      const nextEntry = {
        id: `alt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        acknowledged: false,
        ...alert,
      };
      // Tự động xóa lịch sử cũ khi đạt 50 lần
      if (prev.length >= HISTORY_CONFIG.MAX_ENTRIES) {
        return [nextEntry];
      }
      return [nextEntry, ...prev];
    });
  };

  // Realtime simulation or WebSocket (/ws/dashboard) + initial REST fetch
  useEffect(() => {
    if (dataMode === 'api') {
      httpClient.setBaseUrl(apiConfig.apiBaseUrl);

      // Initial snapshot & SSE stream for /api/v1/alerts
      const applyAlertFeed = (feed) => {
        if (!feed) return;
        const incoming = [
          ...(Array.isArray(feed.active_alerts) ? feed.active_alerts : []),
          ...(Array.isArray(feed.history) ? feed.history : []),
        ];
        if (incoming.length === 0) return;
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
      };

      fetch(
        `${apiConfig.apiBaseUrl}/alerts?device_code=${encodeURIComponent(
          ENV.DEFAULT_DEVICE_CODE
        )}&limit=30`
      )
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => applyAlertFeed(data))
        .catch(() => {});

      const alertEs = new EventSource(
        `${apiConfig.apiBaseUrl}/alerts/stream?device_code=${encodeURIComponent(
          ENV.DEFAULT_DEVICE_CODE
        )}`
      );
      alertEs.addEventListener('alert', (e) => {
        try {
          applyAlertFeed(JSON.parse(e.data));
        } catch {
          // ignore parse error
        }
      });

      // Initial load from /sensors/realtime & /sensors/readings
      telemetryService
        .fetchLatest(ENV.DEFAULT_DEVICE_CODE)
        .then((latest) => {
          if (latest) {
            setLiveSeriesByZone((prev) => ({
              ...prev,
              [activeZoneId]: [...(prev[activeZoneId] || []).slice(-29), latest],
            }));
          }
        })
        .catch(() => {});

      telemetryService
        .fetchReadings(ENV.DEFAULT_DEVICE_CODE, HISTORY_CONFIG.MAX_ENTRIES)
        .then((rows) => {
          if (rows.length > 0) {
            setHistoryByZone((prev) => ({ ...prev, [activeZoneId]: rows }));
          }
        })
        .catch(() => {});

      realtimeClient.connect(apiConfig.wsUrl);
      const unsubStatus = realtimeClient.subscribeStatus((status) => {
        setConnectionStatus(status);
      });
      const unsubData = realtimeClient.subscribe((msg) => {
        if (msg.event === 'telemetry' && msg.data) {
          const mapped = mapBackendTelemetry(msg.data, activeZoneId);
          setLiveSeriesByZone((prev) => ({
            ...prev,
            [activeZoneId]: [...(prev[activeZoneId] || []).slice(-29), mapped],
          }));
        }
        if (msg.event === 'actuator_status' && msg.data) {
          const st = msg.data;
          const mapKey = { 'pump-01': st.pump_1, 'spray-01': st.pump_2, 'fan-01': st.fan, 'servo-01': st.servo };
          setDevices((prev) =>
            prev.map((d) => {
              const item = mapKey[d.id];
              if (!item) return d;
              return {
                ...d,
                isOn: Boolean(item.is_on),
                powerPercent: Number(item.intensity ?? 0),
                mode: item.source === 'ai_auto' ? 'auto' : 'manual',
                lastUpdatedBy: item.source || 'Backend',
              };
            })
          );
        }
        if (msg.event === 'action_history' && msg.data) {
          const act = msg.data;
          const actType = act.actuator === 'mister' ? 'spray' : act.actuator;
          setDevices((prev) =>
            prev.map((d) =>
              d.type === actType
                ? {
                    ...d,
                    isOn: act.action === 'on',
                    powerPercent: act.action === 'on' ? 80 : 0,
                    mode: act.source === 'manual' ? 'manual' : 'auto',
                    lastUpdatedBy: act.source || 'Backend',
                  }
                : d
            )
          );
          addAlert({
            level: act.status === 'failed' ? 'warning' : 'info',
            source: `Thiết bị (${act.source})`,
            zoneId: activeZoneId,
            message: `${act.actuator} -> ${act.action?.toUpperCase()} (${act.status}): ${act.reason || ''}`,
          });
        }
        if (msg.event === 'camera_analysis' && msg.data) {
          addAlert({
            level: msg.data.health_status === 'healthy' ? 'info' : 'warning',
            source: 'Camera AI',
            zoneId: activeZoneId,
            message: `Phân tích lá: ${msg.data.health_status} (${msg.data.health_score}%).`,
          });
        }
      });

      return () => {
        unsubStatus();
        unsubData();
        realtimeClient.disconnect();
      };
    }

    realtimeClient.disconnect();
    setConnectionStatus('simulated');

    const timer = setInterval(() => {
      setLiveSeriesByZone((prev) => {
        const updated = { ...prev };
        Object.keys(updated).forEach((zId) => {
          const list = updated[zId] || [];
          const last = list[list.length - 1];
          if (last) {
            const nextPoint = simulateNextTelemetry(last, devicesRef.current);
            updated[zId] = [...list.slice(-29), nextPoint];
          }
        });
        return updated;
      });
    }, 3000);

    return () => clearInterval(timer);
  }, [dataMode, apiConfig.apiBaseUrl, apiConfig.wsUrl]);

  // Scheduled history snapshot every 5 minutes, reset after 50 records
  const appendHistorySnapshot = (snapshotInput = null) => {
    const snap = snapshotInput || {
      ...telemetryRef.current,
      timestamp: new Date().toISOString(),
    };
    setHistoryByZone((prev) => {
      const list = prev[activeZoneId] || [];
      if (list.length >= HISTORY_CONFIG.MAX_ENTRIES) {
        return { ...prev, [activeZoneId]: [snap] };
      }
      return { ...prev, [activeZoneId]: [...list, snap] };
    });
    setNextHistorySyncAt(Date.now() + HISTORY_CONFIG.INTERVAL_MS);
  };

  useEffect(() => {
    const historyTimer = setInterval(() => {
      appendHistorySnapshot();
    }, HISTORY_CONFIG.INTERVAL_MS);

    return () => clearInterval(historyTimer);
  }, [activeZoneId]);

  const clearMonitoringHistory = () => {
    setHistoryByZone((prev) => ({ ...prev, [activeZoneId]: [] }));
  };

  // Apply Auto Fuzzy Control to devices in 'auto' mode for active zone
  useEffect(() => {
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
          lastUpdatedBy: 'AI Fuzzy Engine',
        };
      })
    );
  }, [fuzzyResult]);

  // Log notable AI decisions
  useEffect(() => {
    const topRule = fuzzyResult.triggeredRules[0];
    if (!topRule) return;
    setAiDecisionLogs((prev) => {
      const last = prev[0];
      if (last && last.ruleId === topRule.id && last.zoneId === activeZoneId) {
        return prev;
      }
      const nextLog = {
        id: `dec-${Date.now()}`,
        timestamp: new Date().toISOString(),
        zoneId: activeZoneId,
        ruleId: topRule.id,
        condition: topRule.condition,
        action: topRule.action,
        outputs: fuzzyResult.outputs,
      };
      return prev.length >= HISTORY_CONFIG.MAX_ENTRIES ? [nextLog] : [nextLog, ...prev];
    });
  }, [fuzzyResult.triggeredRules, activeZoneId, fuzzyResult.outputs]);

  // Device controls (HMI Auto/Manual, Start/Stop, Power)
  const toggleDeviceMode = async (deviceId) => {
    setDevices((prev) =>
      prev.map((d) =>
        d.id === deviceId
          ? {
              ...d,
              mode: d.mode === 'auto' ? 'manual' : 'auto',
              lastUpdatedBy: 'Người vận hành (Web HMI)',
            }
          : d
      )
    );
    if (dataMode === 'api') {
      try {
        await telemetryService.sendDeviceCommand(deviceId, { action: 'toggle_mode' });
      } catch {
        // Fallback already updated UI
      }
    }
  };

  const toggleDevicePower = async (deviceId) => {
    setDevices((prev) =>
      prev.map((d) => {
        if (d.id !== deviceId || d.safetyLock) return d;
        const nextOn = !d.isOn;
        return {
          ...d,
          mode: 'manual',
          isOn: nextOn,
          powerPercent: nextOn ? (d.powerPercent > 0 ? d.powerPercent : 75) : 0,
          lastUpdatedBy: 'Điều khiển thủ công (HMI)',
        };
      })
    );
  };

  const setDevicePowerPercent = (deviceId, percent) => {
    const clamped = Math.max(0, Math.min(100, Number(percent) || 0));
    setDevices((prev) =>
      prev.map((d) =>
        d.id === deviceId && !d.safetyLock
          ? {
              ...d,
              mode: 'manual',
              isOn: clamped > 0,
              powerPercent: clamped,
              lastUpdatedBy: 'Điều chỉnh công suất (HMI)',
            }
          : d
      )
    );
  };

  const emergencyStopAll = () => {
    setDevices((prev) =>
      prev.map((d) => ({
        ...d,
        mode: 'manual',
        isOn: false,
        powerPercent: 0,
        safetyLock: true,
        lastUpdatedBy: 'E-STOP (Dừng khẩn cấp)',
      }))
    );
    addAlert({
      level: 'critical',
      source: 'Web HMI Safety',
      zoneId: activeZoneId,
      message: 'Đã kích hoạt E-STOP: Khóa an toàn và ngắt toàn bộ cơ cấu chấp hành.',
    });
  };

  const resetSafetyLock = () => {
    setDevices((prev) =>
      prev.map((d) => ({
        ...d,
        safetyLock: false,
        lastUpdatedBy: 'Mở khóa an toàn',
      }))
    );
    addAlert({
      level: 'info',
      source: 'Web HMI Safety',
      zoneId: activeZoneId,
      message: 'Đã gỡ khóa an toàn E-STOP. Thiết bị sẵn sàng vận hành.',
    });
  };

  const updateSensorThreshold = (sensorKey, nextThreshold) => {
    setThresholds((prev) => ({
      ...prev,
      [sensorKey]: { ...prev[sensorKey], ...nextThreshold },
    }));
    addAlert({
      level: 'info',
      source: 'Cấu hình ngưỡng',
      zoneId: activeZoneId,
      message: `Cập nhật ngưỡng cảm biến ${sensorKey} (${nextThreshold.min} – ${nextThreshold.max}).`,
    });
  };

  const updateCameraConfig = (cameraId, patch) => {
    setCameras((prev) =>
      prev.map((cam) => (cam.id === cameraId ? { ...cam, ...patch } : cam))
    );
  };

  // Run AI Pest Detection
  const runPestDetection = async ({ imageDataUrl = null, scenarioId = null } = {}) => {
    setIsScanningPest(true);
    try {
      const result = await aiService.detectPestFromImage({
        imageDataUrl,
        scenarioId,
        mode: dataMode,
      });
      const enriched = { ...result, zoneId: activeZoneId };
      setPestScans((prev) =>
        prev.length >= HISTORY_CONFIG.MAX_ENTRIES ? [enriched] : [enriched, ...prev]
      );

      if (result.primaryPest.id !== 'healthy') {
        addAlert({
          level: result.primaryPest.severity === 'critical' ? 'critical' : 'warning',
          source: 'AI Nhận diện sâu bệnh',
          zoneId: activeZoneId,
          message: `Phát hiện ${result.primaryPest.name} (Độ tin cậy ${result.confidence}%). Khuyến nghị: ${result.primaryPest.recommendedIoTAction}`,
        });
      }
      return enriched;
    } catch (err) {
      addAlert({
        level: 'critical',
        source: 'AI Inference',
        zoneId: activeZoneId,
        message: `Lỗi phân tích AI: ${err.message}`,
      });
      return null;
    } finally {
      setIsScanningPest(false);
    }
  };

  const acknowledgeAlert = (alertId) => {
    setAlerts((prev) =>
      prev.map((a) => (a.id === alertId ? { ...a, acknowledged: true } : a))
    );
  };

  const acknowledgeAllAlerts = () => {
    setAlerts((prev) => prev.map((a) => ({ ...a, acknowledged: true })));
  };

  const unreadAlertsCount = useMemo(
    () => alerts.filter((a) => !a.acknowledged).length,
    [alerts]
  );

  const value = {
    theme,
    setTheme,
    toggleTheme,
    dataMode,
    setDataMode,
    connectionStatus,
    apiConfig,
    setApiConfig,
    zones,
    activeZoneId,
    setActiveZoneId,
    activeZone,
    thresholds,
    updateSensorThreshold,
    currentTelemetry,
    activeLiveSeries,
    activeHistory,
    historyByZone,
    nextHistorySyncAt,
    recordHistorySnapshotNow: appendHistorySnapshot,
    clearMonitoringHistory,
    clearAlertsHistory: () => setAlerts([]),
    devices,
    toggleDeviceMode,
    toggleDevicePower,
    setDevicePowerPercent,
    emergencyStopAll,
    resetSafetyLock,
    cameras,
    activeCamera,
    updateCameraConfig,
    cameraMode,
    setCameraMode,
    pestScans,
    latestPestScan: pestScans[0] || null,
    isScanningPest,
    runPestDetection,
    fuzzyResult,
    aiDecisionLogs,
    alerts,
    unreadAlertsCount,
    acknowledgeAlert,
    acknowledgeAllAlerts,
    addAlert,
  };

  return <GardenContext.Provider value={value}>{children}</GardenContext.Provider>;
}

export function useGarden() {
  const ctx = useContext(GardenContext);
  if (!ctx) {
    throw new Error('useGarden must be used inside GardenProvider');
  }
  return ctx;
}
