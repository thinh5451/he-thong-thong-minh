import React from 'react';
import {
  Menu,
  Moon,
  Radio,
  Sprout,
  Sun,
  Wifi,
} from 'lucide-react';
import { useGarden } from '@/app/GardenContext';
import { Badge } from '@/components/ui/Badge';
import { getSensorHealthStatus } from '@/utils/formatters';

export function Topbar({ onOpenMobileMenu }) {
  const {
    theme,
    setTheme,
    activeZone,
    currentTelemetry,
    thresholds,
    latestPestScan,
    connectionStatus,
    dataMode,
    devices,
  } = useGarden();

  const hasSafetyLock = devices.some((d) => d.safetyLock);
  const sensorStatuses = ['temperature', 'airHumidity', 'soilMoisture', 'lightLux'].map((k) =>
    getSensorHealthStatus(currentTelemetry?.[k], thresholds?.[k])
  );
  const hasCritical =
    hasSafetyLock ||
    sensorStatuses.includes('critical') ||
    latestPestScan?.primaryPest?.severity === 'critical';
  const hasWarning =
    sensorStatuses.includes('warning') ||
    (latestPestScan?.primaryPest && latestPestScan.primaryPest.id !== 'healthy');
  const gardenStatusBadge = hasCritical
    ? { variant: 'danger', text: 'Vườn: Cảnh báo' }
    : hasWarning
    ? { variant: 'warning', text: 'Vườn: Cần chú ý' }
    : { variant: 'success', text: 'Vườn: Tốt' };

  const connMap = {
    simulated: { variant: 'info', label: 'Demo Simulator (Live)' },
    connected: { variant: 'success', label: 'WebSocket Connected' },
    connecting: { variant: 'warning', label: 'Đang kết nối WS...' },
    disconnected: { variant: 'danger', label: 'Mất kết nối Backend' },
    error: { variant: 'danger', label: 'Lỗi kết nối' },
  };
  const conn = connMap[connectionStatus] || connMap.simulated;

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white/90 dark:border-slate-800/80 dark:bg-slate-950/85 px-4 backdrop-blur-md lg:px-6 transition-colors">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="rounded-xl border border-slate-200 bg-white p-2 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-900 lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>

        {/* Dedicated Cải bẹ xanh badge + Live Garden Health */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 dark:border-emerald-500/30 dark:bg-emerald-500/10">
            <Sprout className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">
              {activeZone.name}
            </span>
            <span className="hidden text-[11px] text-emerald-700/80 dark:text-emerald-300/80 sm:inline">
              · {activeZone.areaM2} m²
            </span>
          </div>

          <div className="hidden xl:block">
            <Badge variant={gardenStatusBadge.variant} dot>
              {gardenStatusBadge.text}
            </Badge>
          </div>
        </div>
      </div>

      {/* Status & Moon/Light + Alerts */}
      <div className="flex items-center gap-2">
        <div className="hidden md:flex items-center gap-2">
          <Badge variant={conn.variant} dot>
            {dataMode === 'mock' ? <Radio className="h-3 w-3" /> : <Wifi className="h-3 w-3" />}
            {conn.label}
          </Badge>
        </div>

        {/* Moon / Light Theme Switcher */}
        <div
          className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-900"
          role="group"
          aria-label="Chọn giao diện Moon hoặc Light"
        >
          <button
            type="button"
            onClick={() => setTheme('dark')}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
              theme === 'dark'
                ? 'bg-slate-800 text-violet-300 shadow-sm'
                : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
            }`}
            title="Chế độ Tối (Moon)"
          >
            <Moon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Moon</span>
          </button>
          <button
            type="button"
            onClick={() => setTheme('light')}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
              theme === 'light'
                ? 'bg-white text-amber-600 shadow-sm'
                : 'text-slate-500 hover:text-slate-200 dark:text-slate-400'
            }`}
            title="Chế độ Sáng (Light)"
          >
            <Sun className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Light</span>
          </button>
        </div>

      </div>
    </header>
  );
}
