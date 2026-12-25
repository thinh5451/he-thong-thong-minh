import React from 'react';
import { Badge } from '@/components/ui/Badge';

export function StatCard({
  icon: Icon,
  label,
  value,
  unit,
  optimalRange,
  status = 'normal',
  iconClass = 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20',
  footer,
}) {
  const statusMap = {
    normal: { variant: 'success', text: 'Tối ưu' },
    warning: { variant: 'warning', text: 'Cần lưu ý' },
    critical: { variant: 'danger', text: 'Vượt ngưỡng' },
  };
  const badge = statusMap[status] || statusMap.normal;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-colors hover:border-slate-300 dark:border-slate-800/90 dark:bg-slate-900/75 dark:hover:border-slate-700">
      <div className="flex items-start justify-between gap-2">
        <div className={`flex h-10 w-10 items-center justify-center rounded-xl border ${iconClass}`}>
          {Icon && <Icon className="h-5 w-5" />}
        </div>
        <Badge variant={badge.variant} dot={status !== 'normal'}>
          {badge.text}
        </Badge>
      </div>

      <div className="mt-4">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
        <div className="mt-1 flex items-baseline gap-1.5">
          <span className="font-mono text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            {value}
          </span>
          {unit && (
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {unit}
            </span>
          )}
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between border-t border-slate-100 dark:border-slate-800/80 pt-2.5 text-[11px] text-slate-500 dark:text-slate-400">
        <span>Ngưỡng chuẩn: {optimalRange || '--'}</span>
        {footer}
      </div>
    </div>
  );
}
