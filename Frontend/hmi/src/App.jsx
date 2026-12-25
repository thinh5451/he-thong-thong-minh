import React, { useEffect, useState } from 'react';
import { AlertTriangle, ShieldAlert, X } from 'lucide-react';
import { HmiProvider, useHmi } from '@/context/HmiContext';
import { HmiHeader } from '@/components/HmiHeader';
import { SensorStrip } from '@/components/SensorStrip';
import { ActuatorPanel } from '@/components/ActuatorPanel';
import { FuzzyBrainPanel } from '@/components/FuzzyBrainPanel';
import { ThresholdPanel } from '@/components/ThresholdPanel';
import { AlarmLogPanel } from '@/components/AlarmLogPanel';
import { CameraPanel } from '@/components/CameraPanel';

function HmiConsole() {
  const { devices, alarms, telemetry, thresholds } = useHmi();
  const [activeTab, setActiveTab] = useState('control'); // 'control' | 'fuzzy' | 'config'
  const [pushToast, setPushToast] = useState(null);
  const lastOutSigRef = React.useRef('');
  const hasSafetyLock = devices.some((d) => d.safetyLock);

  const latestAlarm = alarms?.[0];
  useEffect(() => {
    if (!latestAlarm) return;
    setPushToast({
      id: latestAlarm.id,
      title: `Thông báo đẩy (${latestAlarm.source || 'HMI'})`,
      message: latestAlarm.message,
    });
    const timer = setTimeout(() => setPushToast(null), 30000);
    return () => clearTimeout(timer);
  }, [latestAlarm?.id]);

  useEffect(() => {
    if (!telemetry || !thresholds) return;
    const outOfRange = [];
    if (
      telemetry.temperature != null &&
      (telemetry.temperature < thresholds.temperature?.min ||
        telemetry.temperature > thresholds.temperature?.max)
    ) {
      outOfRange.push(`Nhiệt độ (${telemetry.temperature}°C)`);
    }
    if (
      telemetry.airHumidity != null &&
      (telemetry.airHumidity < thresholds.airHumidity?.min ||
        telemetry.airHumidity > thresholds.airHumidity?.max)
    ) {
      outOfRange.push(`Độ ẩm KK (${telemetry.airHumidity}%)`);
    }
    if (
      telemetry.soilMoisture != null &&
      (telemetry.soilMoisture < thresholds.soilMoisture?.min ||
        telemetry.soilMoisture > thresholds.soilMoisture?.max)
    ) {
      outOfRange.push(`Độ ẩm đất (${telemetry.soilMoisture}%)`);
    }
    if (
      telemetry.lightLux != null &&
      (telemetry.lightLux < thresholds.lightLux?.min ||
        telemetry.lightLux > thresholds.lightLux?.max)
    ) {
      outOfRange.push(`Ánh sáng (${telemetry.lightLux} lux)`);
    }
    if (outOfRange.length === 0) {
      lastOutSigRef.current = '';
      return;
    }
    const sig = outOfRange.map((s) => s.split(' ')[0]).join('|');
    if (lastOutSigRef.current === sig) return;
    lastOutSigRef.current = sig;

    setPushToast({
      id: `hmi-telemetry-${Date.now()}`,
      title: 'Thông báo đẩy: Vườn cần kiểm tra ngay',
      message: `${outOfRange.join(', ')} vượt ngưỡng.`,
    });
    const timer = setTimeout(() => setPushToast(null), 30000);
    return () => clearTimeout(timer);
  }, [
    telemetry?.temperature,
    telemetry?.airHumidity,
    telemetry?.soilMoisture,
    telemetry?.lightLux,
  ]);

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <HmiHeader />

      {pushToast && (
        <div className="fixed bottom-5 right-5 z-50 w-full max-w-sm rounded-2xl border border-amber-500/40 bg-white/95 p-4 shadow-2xl backdrop-blur-md dark:bg-slate-900/95">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                {pushToast.title}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPushToast(null)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {pushToast.message && (
            <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">
              {pushToast.message}
            </p>
          )}
          <div className="mt-2.5 grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-2 text-[11px] font-medium text-slate-700 dark:bg-slate-950 dark:text-slate-300">
            <span>Nhiệt độ: {telemetry?.temperature ?? '--'}°C</span>
            <span>Độ ẩm KK: {telemetry?.airHumidity ?? '--'}%</span>
            <span>Độ ẩm đất: {telemetry?.soilMoisture ?? '--'}%</span>
            <span>Ánh sáng: {telemetry?.lightLux ?? '--'} lux</span>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-7xl space-y-5 p-4 lg:p-6">
        {hasSafetyLock && (
          <div className="flex items-center gap-3 rounded-2xl border border-rose-400 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800 dark:border-rose-500/50 dark:bg-rose-950/40 dark:text-rose-200">
            <ShieldAlert className="h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>
              CẢNH BÁO E-STOP: Toàn bộ rơ-le đầu ra đã được ngắt an toàn. Bấm &ldquo;MỞ KHÓA E-STOP&rdquo; ở góc trên bên phải để vận hành lại.
            </span>
          </div>
        )}

        {/* Live 4-Sensor Readout */}
        <SensorStrip />

        {/* HMI Mode Tabs */}
        <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-slate-900">
          {[
            { id: 'control', label: 'Bảng điều khiển Thiết bị (Start / Stop / Auto / Manual)' },
            { id: 'fuzzy', label: 'Bộ não AI Fuzzy & Giả lập' },
            { id: 'config', label: 'Cấu hình Ngưỡng & Kết nối Nội bộ' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex-1 rounded-xl px-4 py-2.5 text-xs font-bold transition-all ${
                activeTab === tab.id
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab === 'control' && (
          <div className="space-y-5">
            <CameraPanel />
            <ActuatorPanel />
          </div>
        )}
        {activeTab === 'fuzzy' && <FuzzyBrainPanel />}
        {activeTab === 'config' && <ThresholdPanel />}

        <AlarmLogPanel />
      </main>
    </div>
  );
}

export default function App() {
  return (
    <HmiProvider>
      <HmiConsole />
    </HmiProvider>
  );
}
