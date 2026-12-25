import React from 'react';

export function RadialGauge({
  value = 0,
  min = 0,
  max = 100,
  unit = '%',
  label,
  color = '#10b981',
  size = 112,
}) {
  const safeVal = Math.max(min, Math.min(max, Number(value) || 0));
  const ratio = max > min ? (safeVal - min) / (max - min) : 0;

  const strokeWidth = 9;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const arcLength = circumference * 0.75;
  const dashOffset = arcLength * (1 - ratio);

  return (
    <div className="flex flex-col items-center">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-[225deg]">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            className="stroke-slate-200 dark:stroke-slate-800"
            strokeWidth={strokeWidth}
            strokeDasharray={`${arcLength} ${circumference}`}
            strokeLinecap="round"
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeDasharray={`${arcLength} ${circumference}`}
            strokeDashoffset={dashOffset}
            strokeLinecap="round"
            className="transition-all duration-500 ease-out"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono text-lg font-bold text-slate-900 dark:text-slate-100">
            {unit === 'lux'
              ? Math.round(safeVal).toLocaleString('vi-VN')
              : safeVal.toFixed(1)}
          </span>
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {unit}
          </span>
        </div>
      </div>
      {label && (
        <span className="mt-1 text-center text-xs font-medium text-slate-700 dark:text-slate-300">
          {label}
        </span>
      )}
    </div>
  );
}
