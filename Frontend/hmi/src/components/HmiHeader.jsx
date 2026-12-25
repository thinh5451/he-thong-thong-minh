import React from 'react';
import {
  Cpu,
  Moon,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sun,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useHmi } from '@/context/HmiContext';

export function HmiHeader() {
  const {
    theme,
    setTheme,
    connectionMode,
    linkStatus,
    devices,
    setAllDevicesMode,
    triggerEmergencyStop,
    resetEmergencyStop,
  } = useHmi();

  const hasSafetyLock = devices.some((d) => d.safetyLock);
  const allAuto = devices.every((d) => d.mode === 'auto');

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/90 lg:px-6">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
        {/* HMI Identity */}
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20">
            <Sliders className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
                AgriSense Web HMI
              </h1>
              <span className="rounded-md bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-700 dark:text-amber-300">
                LOCAL CONSOLE
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Trạm vận hành tại chỗ · Vườn Cải bẹ xanh · Không phụ thuộc Internet để dừng an toàn
            </p>
          </div>
        </div>

        {/* Right Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Connection status */}
          <div
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
              linkStatus === 'offline'
                ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300'
                : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
            }`}
          >
            {linkStatus === 'offline' ? (
              <WifiOff className="h-3.5 w-3.5" />
            ) : connectionMode === 'local_sim' ? (
              <Radio className="h-3.5 w-3.5" />
            ) : (
              <Wifi className="h-3.5 w-3.5" />
            )}
            <span>
              {connectionMode === 'local_sim'
                ? 'HMI Simulator'
                : connectionMode === 'local_controller'
                ? linkStatus === 'offline'
                  ? 'Mất kết nối ESP32'
                  : 'ESP32 Nội bộ'
                : linkStatus === 'offline'
                ? 'Mất kết nối Backend'
                : 'Backend API'}
            </span>
          </div>

          {/* Master Auto / Manual quick toggle */}
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 text-xs dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setAllDevicesMode('auto')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-semibold transition-all ${
                allAuto
                  ? 'bg-violet-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              <Cpu className="h-3.5 w-3.5" />
              All AUTO
            </button>
            <button
              type="button"
              onClick={() => setAllDevicesMode('manual')}
              className={`rounded-lg px-2.5 py-1.5 font-semibold transition-all ${
                !allAuto
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              All MANUAL
            </button>
          </div>

          {/* Moon / Light */}
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={`rounded-lg p-1.5 ${
                theme === 'dark'
                  ? 'bg-slate-800 text-violet-300'
                  : 'text-slate-500'
              }`}
              title="Chế độ Moon (Tối)"
            >
              <Moon className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={`rounded-lg p-1.5 ${
                theme === 'light'
                  ? 'bg-white text-amber-600 shadow-sm'
                  : 'text-slate-400'
              }`}
              title="Chế độ Light (Sáng)"
            >
              <Sun className="h-4 w-4" />
            </button>
          </div>

          {/* Prominent E-STOP */}
          {hasSafetyLock ? (
            <button
              type="button"
              onClick={resetEmergencyStop}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-emerald-600/25 hover:bg-emerald-500"
            >
              <ShieldCheck className="h-4 w-4" />
              MỞ KHÓA E-STOP
            </button>
          ) : (
            <button
              type="button"
              onClick={triggerEmergencyStop}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-rose-600/30 hover:bg-rose-500"
            >
              <ShieldAlert className="h-4 w-4" />
              E-STOP KHẨN CẤP
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
