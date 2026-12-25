import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  History,
  ScanSearch,
  ShieldAlert,
  Sprout,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';

export function GardenHealthHero({
  zone,
  telemetry,
  thresholds,
  devices,
  latestPestScan,
  unreadAlertsCount,
  onNavigateHistory,
  onNavigatePest,
  lastUpdatedText,
}) {
  const sensorKeys = ['temperature', 'airHumidity', 'soilMoisture', 'lightLux'];

  let optimalCount = 0;
  let criticalCount = 0;
  const warnings = [];

  sensorKeys.forEach((key) => {
    const val = Number(telemetry?.[key]);
    const th = thresholds?.[key];
    if (!th || Number.isNaN(val)) return;

    if (val < th.min || val > th.max) {
      criticalCount += 1;
      warnings.push(
        key === 'temperature'
          ? `Nhiệt độ (${val}°C) vượt ngưỡng an toàn`
          : key === 'airHumidity'
          ? `Độ ẩm KK (${val}%) vượt ngưỡng`
          : key === 'soilMoisture'
          ? `Độ ẩm đất (${val}%) vượt ngưỡng`
          : `Ánh sáng (${Math.round(val)} lux) vượt ngưỡng`
      );
    } else if (val >= th.optimalMin && val <= th.optimalMax) {
      optimalCount += 1;
    } else {
      warnings.push(
        key === 'temperature'
          ? `Nhiệt độ (${val}°C) cận ngưỡng`
          : key === 'airHumidity'
          ? `Độ ẩm KK (${val}%) cần theo dõi`
          : key === 'soilMoisture'
          ? `Độ ẩm đất (${val}%) ngoài vùng tối ưu`
          : `Ánh sáng (${Math.round(val)} lux) ngoài vùng tối ưu`
      );
    }
  });

  const pestDetected =
    latestPestScan?.primaryPest && latestPestScan.primaryPest.id !== 'healthy';
  const hasSafetyLock = devices.some((d) => d.safetyLock);
  const runningDevices = devices.filter((d) => d.isOn);

  // Compute health score (0-100)
  let score = 100 - criticalCount * 22 - (4 - optimalCount - criticalCount) * 8;
  if (pestDetected) score -= 22;
  if (hasSafetyLock) score -= 15;
  score = Math.max(20, Math.min(100, score));

  let overall = {
    level: 'good',
    title: 'Vườn Cải bẹ xanh đang phát triển TỐT',
    badgeText: 'Sức khỏe Tối ưu',
    badgeVariant: 'success',
    ringColor: 'text-emerald-600 dark:text-emerald-400',
    strokeColor: '#10b981',
    bgGrad:
      'from-emerald-50 via-white to-teal-50/60 border-emerald-200 dark:from-emerald-950/40 dark:via-slate-900/90 dark:to-slate-900 dark:border-emerald-500/30',
    summary:
      'Tất cả thông số nhiệt độ, độ ẩm và ánh sáng đều nằm trong ngưỡng lý tưởng cho Cải bẹ xanh. Không phát hiện sâu bệnh.',
    Icon: CheckCircle2,
  };

  if (hasSafetyLock || criticalCount > 0 || latestPestScan?.primaryPest?.severity === 'critical') {
    overall = {
      level: 'critical',
      title: hasSafetyLock
        ? 'Hệ thống đang khóa khẩn cấp (E-STOP)'
        : 'Thông báo đẩy: Vườn cần kiểm tra ngay',
      badgeText: 'Cần xử lý ngay',
      badgeVariant: 'danger',
      ringColor: 'text-rose-600 dark:text-rose-400',
      strokeColor: '#f43f5e',
      bgGrad:
        'from-rose-50 via-white to-orange-50/50 border-rose-200 dark:from-rose-950/40 dark:via-slate-900/90 dark:to-slate-900 dark:border-rose-500/40',
      summary: hasSafetyLock
        ? 'Khóa an toàn E-STOP đang bật. Toàn bộ thiết bị tưới/quạt/đèn đang tạm ngắt.'
        : `${warnings.join('. ')}. ${pestDetected ? `AI phát hiện ${latestPestScan.primaryPest.name}.` : ''}`,
      Icon: ShieldAlert,
    };
  } else if (optimalCount < 4 || pestDetected) {
    overall = {
      level: 'warning',
      title: 'Vườn ổn định · Có điểm cần chú ý',
      badgeText: 'Cần theo dõi',
      badgeVariant: 'warning',
      ringColor: 'text-amber-600 dark:text-amber-400',
      strokeColor: '#f59e0b',
      bgGrad:
        'from-amber-50 via-white to-yellow-50/40 border-amber-200 dark:from-amber-950/30 dark:via-slate-900/90 dark:to-slate-900 dark:border-amber-500/35',
      summary: `${
        warnings.length > 0 ? warnings.join(' · ') + '. ' : ''
      }${
        pestDetected
          ? `AI phát hiện ${latestPestScan.primaryPest.name} (${latestPestScan.confidence}%).`
          : 'Bộ não AI Fuzzy đang tự động điều tiết thiết bị.'
      }`,
      Icon: AlertTriangle,
    };
  }

  const StatusIcon = overall.Icon;
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - score / 100);

  return (
    <section
      className={`rounded-2xl border bg-gradient-to-br p-5 shadow-sm transition-colors ${overall.bgGrad}`}
    >
      <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        {/* Left: Health Score Ring + Verdict */}
        <div className="flex items-start gap-4 sm:items-center">
          <div className="relative flex h-20 w-20 shrink-0 items-center justify-center">
            <svg className="h-20 w-20 -rotate-90" viewBox="0 0 80 80">
              <circle
                cx="40"
                cy="40"
                r={radius}
                fill="none"
                strokeWidth="7"
                className="stroke-slate-200 dark:stroke-slate-800"
              />
              <circle
                cx="40"
                cy="40"
                r={radius}
                fill="none"
                strokeWidth="7"
                stroke={overall.strokeColor}
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                strokeLinecap="round"
                className="transition-all duration-500"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className={`font-mono text-lg font-bold ${overall.ringColor}`}>
                {score}%
              </span>
              <span className="text-[9px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                Điểm vườn
              </span>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={overall.badgeVariant} dot>
                <StatusIcon className="h-3 w-3" />
                {overall.badgeText}
              </Badge>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {zone?.cropType} · {zone?.areaM2} m² · Cập nhật {lastUpdatedText}
              </span>
            </div>

            <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white sm:text-xl">
              {overall.title}
            </h1>
            <p className="max-w-2xl text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {overall.summary}
            </p>
          </div>
        </div>

        {/* Right: Manager Quick Summary Pills + Actions */}
        <div className="flex flex-col gap-3 sm:flex-row lg:flex-col lg:items-end">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/60">
              <p className="text-[10px] text-slate-500 dark:text-slate-400">Môi trường</p>
              <p className="mt-0.5 font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                {optimalCount}/4 chuẩn
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/60">
              <p className="text-[10px] text-slate-500 dark:text-slate-400">Thiết bị chạy</p>
              <p className="mt-0.5 font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400">
                {runningDevices.length}/{devices.length} bật
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/60">
              <p className="text-[10px] text-slate-500 dark:text-slate-400">Cảnh báo mới</p>
              <p
                className={`mt-0.5 font-mono text-xs font-bold ${
                  unreadAlertsCount > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {unreadAlertsCount} tin
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onNavigateHistory}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <History className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              Giám sát &amp; Lịch sử
            </button>
            <button
              type="button"
              onClick={onNavigatePest}
              className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-3 py-2 text-xs font-semibold text-white shadow-sm hover:bg-violet-500 dark:bg-violet-500 dark:hover:bg-violet-400"
            >
              <ScanSearch className="h-3.5 w-3.5" />
              Kiểm tra sâu bệnh AI
            </button>
          </div>
        </div>
      </div>

      {/* Active actuators strip */}
      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-3 text-[11px] dark:border-slate-800/80">
        <span className="inline-flex items-center gap-1 font-semibold text-slate-600 dark:text-slate-400">
          <Sprout className="h-3.5 w-3.5 text-emerald-500" />
          Hoạt động tự động hiện tại:
        </span>
        {runningDevices.length === 0 ? (
          <span className="text-slate-500 dark:text-slate-400">
            Các thiết bị đang ở trạng thái chờ tiết kiệm điện.
          </span>
        ) : (
          runningDevices.map((d) => (
            <span
              key={d.id}
              className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-medium text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
            >
              <Cpu className="h-3 w-3" />
              {d.name}: {d.powerPercent}% ({d.mode.toUpperCase()})
            </span>
          ))
        )}
      </div>
    </section>
  );
}
