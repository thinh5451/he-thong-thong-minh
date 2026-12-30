import React from 'react';
import { Droplets, Sprout, Sun, Thermometer } from 'lucide-react';
import { HMI_SENSORS } from '@/config/hmiDefaults';
import { useHmi } from '@/context/HmiContext';

const ICONS = {
  temperature: Thermometer,
  airHumidity: Droplets,
  soilMoisture: Sprout,
  lightLux: Sun,
};

export function SensorStrip() {
  const { telemetry, thresholds } = useHmi();

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {HMI_SENSORS.map((s) => {
        const Icon = ICONS[s.key] || Thermometer;
        const raw = telemetry[s.key];
        const hasVal = raw !== null && raw !== undefined && !Number.isNaN(Number(raw));
        const val = hasVal ? Number(raw) : 0;
        const th = thresholds[s.key];
        const isOut = hasVal && (val < th.min || val > th.max);
        const isWarn = hasVal && !isOut && (val < th.optimalMin || val > th.optimalMax);

        return (
          <div
            key={s.key}
            className={`flex items-center justify-between rounded-2xl border p-3.5 ${
              isOut
                ? 'border-rose-300 bg-rose-50 dark:border-rose-500/40 dark:bg-rose-950/20'
                : isWarn
                ? 'border-amber-300 bg-amber-50 dark:border-amber-500/40 dark:bg-amber-950/20'
                : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/80'
            }`}
          >
            <div className="flex items-center gap-3">
              <div
                style={{ backgroundColor: `${s.color}20`, color: s.color }}
                className="flex h-10 w-10 items-center justify-center rounded-xl"
              >
                <Icon className="h-5 w-5" />
              </div>
              <div>
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {s.label}
                </p>
                <p className="font-mono text-xl font-bold text-slate-900 dark:text-white">
                  {!hasVal
                    ? '--'
                    : s.key === 'lightLux'
                    ? Math.round(val).toLocaleString('vi-VN')
                    : val.toFixed(1)}{' '}
                  <span className="text-xs font-medium text-slate-500">{s.unit}</span>
                </p>
              </div>
            </div>

            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                !hasVal
                  ? 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                  : isOut
                  ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300'
                  : isWarn
                  ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                  : 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {!hasVal ? 'CHỜ DỮ LIỆU' : isOut ? 'VƯỢT NGƯỠNG' : isWarn ? 'CẬN' : 'CHUẨN'}
            </span>
          </div>
        );
      })}
    </div>
  );
}
