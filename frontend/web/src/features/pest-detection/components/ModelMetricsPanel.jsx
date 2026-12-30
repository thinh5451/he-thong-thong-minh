import React from 'react';
import { AI_MODEL_METRICS } from '@/config/gardenDefaults';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';

export function ModelMetricsPanel() {
  const { visionModel } = AI_MODEL_METRICS;

  const metrics = [
    { label: 'Precision', value: `${visionModel.precision}%`, color: 'text-emerald-600 dark:text-emerald-400' },
    { label: 'Recall', value: `${visionModel.recall}%`, color: 'text-sky-600 dark:text-sky-400' },
    { label: 'F1-Score', value: `${visionModel.f1Score}%`, color: 'text-violet-600 dark:text-violet-400' },
    { label: 'Độ trễ TB', value: `${visionModel.avgLatencyMs} ms`, color: 'text-amber-600 dark:text-amber-400' },
  ];

  return (
    <Card
      title="Chỉ số đánh giá mô hình Thị giác máy tính"
      subtitle={visionModel.name}
      action={<Badge variant="ai">{visionModel.classes} lớp bệnh</Badge>}
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {metrics.map((m) => (
          <div
            key={m.label}
            className="rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950/70 p-3 text-center"
          >
            <p className="text-[11px] text-slate-500 dark:text-slate-400">{m.label}</p>
            <p className={`mt-1 font-mono text-lg font-bold ${m.color}`}>{m.value}</p>
          </div>
        ))}
      </div>
      <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">
        Tập dữ liệu huấn luyện:{' '}
        <span className="text-slate-800 dark:text-slate-200">{visionModel.dataset}</span>
      </p>
    </Card>
  );
}
