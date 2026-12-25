import React from 'react';
import { Bug, ScanSearch, Sprout } from 'lucide-react';
import { CAMERA_MODES, PEST_CATALOG } from '@/constants/pestCatalog';

export function ModeSwitcherBar({
  cameraMode,
  onChangeMode,
  onRunScenario,
  isScanning,
}) {
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/80 p-4 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Chế độ hoạt động:
        </span>
        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-950 p-1">
          <button
            type="button"
            onClick={() => onChangeMode(CAMERA_MODES.MONITORING)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
              cameraMode === CAMERA_MODES.MONITORING
                ? 'bg-emerald-500 text-white dark:text-slate-950 font-semibold'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            <Sprout className="h-3.5 w-3.5" />
            Giám sát sinh trưởng
          </button>
          <button
            type="button"
            onClick={() => onChangeMode(CAMERA_MODES.PEST_DETECTION)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
              cameraMode === CAMERA_MODES.PEST_DETECTION
                ? 'bg-violet-600 dark:bg-violet-500 text-white font-semibold shadow-md shadow-violet-500/20'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            <ScanSearch className="h-3.5 w-3.5" />
            Nhận diện sâu bệnh (AI)
          </button>
        </div>
      </div>

      {/* Quick Scenario triggers for testing Cải bẹ xanh diseases */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
          <Bug className="h-3.5 w-3.5 text-violet-500 dark:text-violet-400" />
          Kiểm thử bệnh Cải bẹ xanh:
        </span>
        {PEST_CATALOG.map((pest) => (
          <button
            key={pest.id}
            type="button"
            disabled={isScanning}
            onClick={() => onRunScenario(pest.id)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:border-violet-400 hover:text-violet-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:border-violet-500/50 dark:hover:text-white disabled:opacity-50"
          >
            {pest.name.split('(')[0].trim()}
          </button>
        ))}
      </div>
    </div>
  );
}
