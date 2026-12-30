import React from 'react';
import { AlertTriangle, CheckCircle2, Cpu, ShieldCheck, Stethoscope } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { formatDateTime } from '@/utils/formatters';

const SEVERITY_MAP = {
  none: { variant: 'success', label: 'An toàn · Khỏe mạnh' },
  medium: { variant: 'warning', label: 'Mức độ trung bình' },
  high: { variant: 'danger', label: 'Nguy cơ cao' },
  critical: { variant: 'danger', label: 'Khẩn cấp' },
};

export function PestAnalysisResult({ scan, onApplyRecommendedIoT }) {
  if (!scan) {
    return (
      <Card title="Kết quả chẩn đoán AI">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Chưa có lần quét nào. Hãy nhấn &ldquo;Chụp &amp; Quét AI&rdquo; trên Camera hoặc tải ảnh lên.
        </p>
      </Card>
    );
  }

  const pest = scan.primaryPest;
  const sev = SEVERITY_MAP[pest?.severity || 'none'] || SEVERITY_MAP.none;
  const isHealthy = pest?.id === 'healthy';

  return (
    <Card
      title="Kết quả chẩn đoán AI"
      subtitle={`Cập nhật: ${formatDateTime(scan.timestamp)} · Độ trễ: ${scan.inferenceMs}ms`}
      action={
        <Badge variant={sev.variant} dot={!isHealthy}>
          {sev.label}
        </Badge>
      }
    >
      <div className="space-y-4">
        <div
          className={`flex items-start gap-3 rounded-xl border p-4 ${
            isHealthy
              ? 'border-emerald-200 bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-500/10'
              : 'border-rose-200 bg-rose-50 dark:border-rose-500/30 dark:bg-rose-500/10'
          }`}
        >
          {isHealthy ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                {pest?.name}
              </h4>
              <span className="rounded-lg bg-white/80 dark:bg-slate-950/70 px-2.5 py-1 font-mono text-xs font-bold text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-transparent">
                Confidence: {scan.confidence}%
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
              {pest?.symptoms}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950/60 p-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <Stethoscope className="h-4 w-4" />
              Phác đồ xử lý khuyến nghị
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
              {pest?.treatment}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950/60 p-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-violet-700 dark:text-violet-300">
              <Cpu className="h-4 w-4" />
              Liên kết hành động IoT
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
              {pest?.recommendedIoTAction}
            </p>
            {!isHealthy && onApplyRecommendedIoT && (
              <button
                type="button"
                onClick={() => onApplyRecommendedIoT(pest)}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-violet-100 text-violet-800 hover:bg-violet-200 dark:bg-violet-500/20 dark:text-violet-200 dark:hover:bg-violet-500/30 px-3 py-1.5 text-[11px] font-semibold"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Áp dụng phản ứng IoT (Tăng thông gió)
              </button>
            )}
          </div>
        </div>

        {scan.detections?.length > 0 && (
          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Đối tượng phát hiện ({scan.detections.length} vùng)
            </p>
            <div className="flex flex-wrap gap-2">
              {scan.detections.map((d, i) => (
                <div
                  key={d.id}
                  className="rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950 px-3 py-1.5 font-mono text-[11px] text-slate-700 dark:text-slate-300"
                >
                  #{i + 1} {d.label} · {d.confidence}% · Box({d.bbox.x}%, {d.bbox.y}%)
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
