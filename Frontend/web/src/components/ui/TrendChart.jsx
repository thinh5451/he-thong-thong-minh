import React from 'react';
import { formatTime } from '@/utils/formatters';

export function TrendChart({
  data = [],
  series = [],
  height = 240,
  emptyMessage = 'Chưa có dữ liệu chuỗi thời gian',
}) {
  if (!data || data.length < 2 || series.length === 0) {
    return (
      <div
        style={{ height }}
        className="flex items-center justify-center rounded-xl border border-dashed border-slate-300 dark:border-slate-800 text-xs text-slate-500"
      >
        {emptyMessage}
      </div>
    );
  }

  const width = 680;
  const padLeft = 44;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 28;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const allValues = series.flatMap((s) => data.map((d) => Number(d[s.key]) || 0));
  const rawMin = Math.min(...allValues);
  const rawMax = Math.max(...allValues);
  const spread = rawMax - rawMin || 10;
  const minY = Math.floor(rawMin - spread * 0.15);
  const maxY = Math.ceil(rawMax + spread * 0.15);

  const getX = (idx) => padLeft + (idx / (data.length - 1)) * innerW;
  const getY = (val) =>
    padTop + innerH - ((val - minY) / (maxY - minY || 1)) * innerH;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) =>
    Number((minY + t * (maxY - minY)).toFixed(1))
  );

  const xTickIndices = [0, Math.floor((data.length - 1) / 2), data.length - 1];

  return (
    <div className="w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full overflow-visible"
        style={{ height }}
      >
        <defs>
          {series.map((s) => (
            <linearGradient
              key={`grad-${s.key}`}
              id={`grad-${s.key}`}
              x1="0"
              y1="0"
              x2="0"
              y2="1"
            >
              <stop offset="0%" stopColor={s.color} stopOpacity="0.28" />
              <stop offset="100%" stopColor={s.color} stopOpacity="0.0" />
            </linearGradient>
          ))}
        </defs>

        {yTicks.map((tick) => {
          const y = getY(tick);
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                className="stroke-slate-200 dark:stroke-slate-800"
                strokeDasharray="3 3"
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-500 text-[10px] font-mono"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {xTickIndices.map((idx) => (
          <text
            key={idx}
            x={getX(idx)}
            y={height - 6}
            textAnchor="middle"
            className="fill-slate-500 text-[10px] font-mono"
          >
            {formatTime(data[idx].timestamp)}
          </text>
        ))}

        {series.map((s) => {
          const pts = data.map((d, idx) => `${getX(idx)},${getY(Number(d[s.key]) || 0)}`);
          const linePath = `M ${pts.join(' L ')}`;
          const areaPath = `${linePath} L ${getX(data.length - 1)},${
            padTop + innerH
          } L ${getX(0)},${padTop + innerH} Z`;

          const lastVal = data[data.length - 1]?.[s.key];
          const lastX = getX(data.length - 1);
          const lastY = getY(Number(lastVal) || 0);

          return (
            <g key={s.key}>
              <path d={areaPath} fill={`url(#grad-${s.key})`} />
              <path
                d={linePath}
                fill="none"
                stroke={s.color}
                strokeWidth="2.2"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              <circle
                cx={lastX}
                cy={lastY}
                r="4"
                fill={s.color}
                className="stroke-white dark:stroke-slate-900"
                strokeWidth="2"
              />
            </g>
          );
        })}
      </svg>

      <div className="mt-2 flex flex-wrap items-center justify-end gap-4 px-2">
        {series.map((s) => (
          <div key={s.key} className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: s.color }}
            />
            <span>{s.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
