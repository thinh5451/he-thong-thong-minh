import React, { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { AlertTriangle, X } from 'lucide-react';
import { Sidebar } from '@/layouts/Sidebar';
import { Topbar } from '@/layouts/Topbar';
import { useGarden } from '@/app/GardenContext';

export function DashboardLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { alerts, currentTelemetry, thresholds } = useGarden();
  const [pushToast, setPushToast] = useState(null);
  const lastOutSigRef = React.useRef('');

  const latestAlert = alerts?.[0];

  useEffect(() => {
    if (!latestAlert) return;
    setPushToast(latestAlert);
    const timer = setTimeout(() => {
      setPushToast(null);
    }, 30000);
    return () => clearTimeout(timer);
  }, [latestAlert?.id]);

  // Also trigger 30s push notification when telemetry exceeds thresholds
  useEffect(() => {
    if (!currentTelemetry || !thresholds) return;
    const outOfRange = [];
    if (
      currentTelemetry.temperature != null &&
      (currentTelemetry.temperature < thresholds.temperature?.min ||
        currentTelemetry.temperature > thresholds.temperature?.max)
    ) {
      outOfRange.push(`Nhiệt độ (${currentTelemetry.temperature}°C)`);
    }
    if (
      currentTelemetry.airHumidity != null &&
      (currentTelemetry.airHumidity < thresholds.airHumidity?.min ||
        currentTelemetry.airHumidity > thresholds.airHumidity?.max)
    ) {
      outOfRange.push(`Độ ẩm KK (${currentTelemetry.airHumidity}%)`);
    }
    if (
      currentTelemetry.soilMoisture != null &&
      (currentTelemetry.soilMoisture < thresholds.soilMoisture?.min ||
        currentTelemetry.soilMoisture > thresholds.soilMoisture?.max)
    ) {
      outOfRange.push(`Độ ẩm đất (${currentTelemetry.soilMoisture}%)`);
    }
    if (
      currentTelemetry.lightLux != null &&
      (currentTelemetry.lightLux < thresholds.lightLux?.min ||
        currentTelemetry.lightLux > thresholds.lightLux?.max)
    ) {
      outOfRange.push(`Ánh sáng (${currentTelemetry.lightLux} lux)`);
    }
    if (outOfRange.length === 0) {
      lastOutSigRef.current = '';
      return;
    }
    const sig = outOfRange.map((s) => s.split(' ')[0]).join('|');
    if (lastOutSigRef.current === sig) return;
    lastOutSigRef.current = sig;

    setPushToast({
      id: `telemetry-${Date.now()}`,
      title: 'Thông báo đẩy: Vườn cần kiểm tra ngay',
      message: `${outOfRange.join(', ')} vượt ngưỡng.`,
    });
    const timer = setTimeout(() => setPushToast(null), 30000);
    return () => clearTimeout(timer);
  }, [
    currentTelemetry?.temperature,
    currentTelemetry?.airHumidity,
    currentTelemetry?.soilMoisture,
    currentTelemetry?.lightLux,
  ]);

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 transition-colors duration-200">
      <Sidebar
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((v) => !v)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar onOpenMobileMenu={() => setMobileOpen(true)} />
        <main className="flex-1 p-4 lg:p-6">
          <div className="mx-auto max-w-7xl space-y-6">
            <Outlet />
          </div>
        </main>
      </div>

      {pushToast && (
        <div className="fixed bottom-5 right-5 z-50 w-full max-w-sm rounded-2xl border border-amber-500/40 bg-white/95 p-4 shadow-2xl backdrop-blur-md dark:bg-slate-900/95">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                {pushToast.title || 'Thông báo cảnh báo vườn'}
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
            <span>Nhiệt độ: {currentTelemetry?.temperature ?? '--'}°C</span>
            <span>Độ ẩm KK: {currentTelemetry?.airHumidity ?? '--'}%</span>
            <span>Độ ẩm đất: {currentTelemetry?.soilMoisture ?? '--'}%</span>
            <span>Ánh sáng: {currentTelemetry?.lightLux ?? '--'} lux</span>
          </div>
        </div>
      )}
    </div>
  );
}
