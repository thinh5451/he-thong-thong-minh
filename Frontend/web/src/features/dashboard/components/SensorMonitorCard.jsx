import React from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';

export function SensorMonitorCard({
  icon: Icon,
  label,
  value,
  rawValue,
  prevValue,
  unit,
  threshold,
  minScale,
  maxScale,
  status = 'normal',
  iconClass,
}) {
  const statusMap = {
    normal: { variant: 'success', text: 'Tối ưu' },
    warning: { variant: 'warning', text: 'Cần lưu ý' },
    critical: { variant: 'danger', text: 'Vượt ngưỡng' },
  };
  const badge = statusMap[status] || statusMap.normal;

  const span = maxScale - minScale || 1;
  const optStartPct = Math.max(0, Math.min(100, ((threshold.optimalMin - minScale) / span) * 100));
  const optWidthPct = Math.max(
    4,
    Math.min(100 - optStartPct, ((threshold.optimalMax - threshold.optimalMin) / span) * 100)
  );
  const currentPct = Math.max(
    2,
    Math.min(98, ((Number(rawValue) - minScale) / span) * 100)
  );

  // Trend delta vs previous reading
  const hasPrev = prevValue !== undefined && prevValue !== null;
  const delta = hasPrev ? Number(rawValue) - Number(prevValue) : 0;
  const deltaThreshold = unit === 'lux' ? 30 : 0.05;
  const trendUp = delta > deltaThreshold;
  const trendDown = delta < -deltaThreshold;

  const formattedDelta =
    unit === 'lux' ? Math.round(Math.abs(delta)) : Math.abs(delta).toFixed(1);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-all hover:border-slate-300 dark:border-slate-800/90 dark:bg-slate-900/75 dark:hover:border-slate-700">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div
            className={`flex h-10 w-10 items-center justify-center rounded-xl border ${iconClass}`}
          >
            {Icon && <Icon className="h-5 w-5" />}
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              {label}
            </p>
            <div className="mt-0.5 flex items-center gap-1 text-[11px]">
              {trendUp ? (
                <span className="inline-flex items-center font-medium text-orange-600 dark:text-orange-400">
                  <ArrowUpRight className="h-3 w-3" /> +{formattedDelta}
                </span>
              ) : trendDown ? (
                <span className="inline-flex items-center font-medium text-sky-600 dark:text-sky-400">
                  <ArrowDownRight className="h-3 w-3" /> -{formattedDelta}
                </span>
              ) : (
                <span className="inline-flex items-center gap-0.5 text-slate-400">
                  <Minus className="h-3 w-3" /> Ổn định
                </span>
              )}
            </div>
          </div>
        </div>

        <Badge variant={badge.variant} dot={status !== 'normal'}>
          {badge.text}
        </Badge>
      </div>

      {/* Main Value */}
      <div className="mt-4 flex items-baseline gap-1.5">
        <span className="font-mono text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
          {value}
        </span>
        {unit && (
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {unit}
          </span>
        )}
      </div>

      {/* Visual Optimal Range Progress Bar */}
      <div className="mt-3.5 space-y-1.5">
        <div className="relative h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800">
          {/* Green optimal zone */}
          <div
            style={{ left: `${optStartPct}%`, width: `${optWidthPct}%` }}
            className="absolute inset-y-0 rounded-full bg-emerald-400/35 dark:bg-emerald-500/35"
          />
          {/* Live marker */}
          <div
            style={{ left: `${currentPct}%` }}
            className={`absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow dark:border-slate-950 ${
              status === 'normal'
                ? 'bg-emerald-500'
                : status === 'warning'
                ? 'bg-amber-500'
                : 'bg-rose-500'
            }`}
          />
        </div>

        <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
          <span>Min: {threshold.min}</span>
          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
            Chuẩn: {threshold.optimalMin}–{threshold.optimalMax} {unit}
          </span>
          <span>Max: {threshold.max}</span>
        </div>
      </div>
    </div>
  );
}
