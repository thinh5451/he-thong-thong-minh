import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  BrainCircuit,
  Droplets,
  Sprout,
  Sun,
  Thermometer,
} from 'lucide-react';
import { useGarden } from '@/app/GardenContext';
import { SENSOR_METADATA } from '@/constants/sensorTypes';
import { CAMERA_MODES } from '@/constants/pestCatalog';
import { Card } from '@/components/ui/Card';
import { TrendChart } from '@/components/ui/TrendChart';
import { Badge } from '@/components/ui/Badge';
import { CameraFeedViewport } from '@/features/camera/components/CameraFeedViewport';
import { SensorMonitorCard } from '@/features/dashboard/components/SensorMonitorCard';
import {
  formatSensorValue,
  formatTime,
  getSensorHealthStatus,
} from '@/utils/formatters';

const SENSOR_ICONS = {
  Thermometer,
  Droplets,
  Sprout,
  Sun,
};

export function DashboardPage() {
  const navigate = useNavigate();
  const {
    activeZone,
    currentTelemetry,
    activeLiveSeries,
    thresholds,
    devices,
    activeCamera,
    updateCameraConfig,
    cameraMode,
    setCameraMode,
    latestPestScan,
    isScanningPest,
    runPestDetection,
    fuzzyResult,
    alerts,
    unreadAlertsCount,
  } = useGarden();

  const [chartTab, setChartTab] = useState('climate'); // 'climate' | 'light'

  const prevTelemetry =
    activeLiveSeries.length >= 2
      ? activeLiveSeries[activeLiveSeries.length - 2]
      : null;

  return (
    <div className="space-y-6">
      {/* 4 Visual Environmental Cards with Trend & Safe Range Bar */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {SENSOR_METADATA.map((meta) => {
          const val = currentTelemetry[meta.key];
          const prevVal = prevTelemetry ? prevTelemetry[meta.key] : null;
          const th = thresholds[meta.key];
          const status = getSensorHealthStatus(val, th);
          const Icon = SENSOR_ICONS[meta.icon] || Activity;

          return (
            <SensorMonitorCard
              key={meta.key}
              icon={Icon}
              iconClass={meta.bgClass}
              label={meta.label}
              value={formatSensorValue(val, meta.key)}
              rawValue={val}
              prevValue={prevVal}
              unit={meta.unit}
              threshold={th}
              minScale={meta.minScale}
              maxScale={meta.maxScale}
              status={status}
            />
          );
        })}
      </div>

      {/* 3. Main Monitoring Grid: Live Camera + Trend Chart | AI Summary + Devices Status + Alerts */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left Column */}
        <div className="space-y-6 xl:col-span-7">
          <Card
            title="Quan sát trực tiếp Luống Cải bẹ xanh (Camera + AI)"
            subtitle={`Chế độ: ${
              cameraMode === CAMERA_MODES.PEST_DETECTION
                ? 'Nhận diện sâu bệnh AI'
                : 'Giám sát sinh trưởng'
            }`}
            action={
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setCameraMode(
                      cameraMode === CAMERA_MODES.PEST_DETECTION
                        ? CAMERA_MODES.MONITORING
                        : CAMERA_MODES.PEST_DETECTION
                    )
                  }
                  className="rounded-lg border border-violet-300 bg-violet-50 px-2.5 py-1 text-[11px] font-semibold text-violet-700 hover:bg-violet-100 dark:border-violet-500/40 dark:bg-violet-500/15 dark:text-violet-200 dark:hover:bg-violet-500/25"
                >
                  Đổi Mode AI
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/camera')}
                  className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline"
                >
                  Mở toàn màn hình
                </button>
              </div>
            }
          >
            <CameraFeedViewport
              camera={activeCamera}
              cameraMode={cameraMode}
              detections={latestPestScan?.detections || []}
              telemetry={currentTelemetry}
              isScanning={isScanningPest}
              onCaptureFrame={(img) => {
                setCameraMode(CAMERA_MODES.PEST_DETECTION);
                runPestDetection({ imageDataUrl: img });
              }}
              onChangeSourceType={(sourceType) =>
                updateCameraConfig(activeCamera.id, { sourceType })
              }
              compact
            />
          </Card>

          <Card
            title="Biểu đồ diễn biến môi trường vườn"
            subtitle="Theo dõi xu hướng trực tiếp để phát hiện biến động sớm"
            action={
              <div className="flex gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 text-[11px] dark:border-slate-800 dark:bg-slate-950">
                <button
                  type="button"
                  onClick={() => setChartTab('climate')}
                  className={`rounded-lg px-2.5 py-1 font-semibold ${
                    chartTab === 'climate'
                      ? 'bg-white text-emerald-700 shadow-sm dark:bg-emerald-500/20 dark:text-emerald-300'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Nhiệt độ &amp; Độ ẩm
                </button>
                <button
                  type="button"
                  onClick={() => setChartTab('light')}
                  className={`rounded-lg px-2.5 py-1 font-semibold ${
                    chartTab === 'light'
                      ? 'bg-white text-amber-700 shadow-sm dark:bg-amber-500/20 dark:text-amber-300'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Ánh sáng (Lux)
                </button>
              </div>
            }
          >
            {chartTab === 'climate' ? (
              <TrendChart
                data={activeLiveSeries}
                series={[
                  { key: 'temperature', label: 'Nhiệt độ (°C)', color: '#fb923c' },
                  { key: 'airHumidity', label: 'Ẩm KK (%)', color: '#38bdf8' },
                  { key: 'soilMoisture', label: 'Ẩm đất (%)', color: '#34d399' },
                ]}
              />
            ) : (
              <TrendChart
                data={activeLiveSeries}
                series={[{ key: 'lightLux', label: 'Ánh sáng (lux)', color: '#eab308' }]}
              />
            )}
          </Card>
        </div>

        {/* Right Column */}
        <div className="space-y-6 xl:col-span-5">
          {/* AI Health + Fuzzy */}
          <Card
            title="Tình trạng Sâu bệnh &amp; Tự động hóa"
            action={<Badge variant="ai">AI + Fuzzy</Badge>}
          >
            <div className="space-y-3">
              {latestPestScan && (
                <div
                  className={`rounded-xl border p-3.5 ${
                    latestPestScan.primaryPest?.id === 'healthy'
                      ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/30 dark:bg-emerald-500/10'
                      : 'border-rose-200 bg-rose-50/70 dark:border-rose-500/30 dark:bg-rose-500/10'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      Chẩn đoán lá Cải bẹ xanh
                    </span>
                    <Badge
                      variant={
                        latestPestScan.primaryPest?.id === 'healthy'
                          ? 'success'
                          : 'danger'
                      }
                    >
                      {latestPestScan.confidence}%
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs font-bold text-slate-900 dark:text-slate-100">
                    {latestPestScan.primaryPest?.name}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                    {latestPestScan.primaryPest?.treatment}
                  </p>
                </div>
              )}

              <div className="rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950/70 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-violet-700 dark:text-violet-300">
                    <BrainCircuit className="h-4 w-4" />
                    Trạng thái điều tiết tự động
                  </span>
                  <Badge variant="info">
                    {fuzzyResult.triggeredRules[0]?.id || 'R0'}
                  </Badge>
                </div>
                <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">
                  {fuzzyResult.triggeredRules[0]?.condition} →{' '}
                  <strong className="text-emerald-600 dark:text-emerald-400">
                    {fuzzyResult.triggeredRules[0]?.action}
                  </strong>
                </p>
              </div>
            </div>
          </Card>

          {/* Read-only Device Status Summary for Manager */}
          <Card
            title="Trạng thái Thiết bị tại Vườn"
            subtitle="Chế độ giám sát (điều khiển thực hiện trên Web HMI riêng)"
          >
            <div className="space-y-2.5">
              {devices.map((dev) => (
                <div
                  key={dev.id}
                  className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800/80 dark:bg-slate-950/60 px-3.5 py-2.5"
                >
                  <div className="min-w-0 pr-3">
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          dev.safetyLock
                            ? 'bg-rose-500'
                            : dev.isOn
                            ? 'bg-emerald-500 animate-pulse'
                            : 'bg-slate-400'
                        }`}
                      />
                      <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                        {dev.name}
                      </p>
                    </div>
                    <p className="mt-0.5 pl-4 text-[11px] text-slate-500 dark:text-slate-400">
                      Chế độ: {dev.mode.toUpperCase()} · Công suất {dev.powerPercent}%
                    </p>
                  </div>

                  <Badge
                    variant={
                      dev.safetyLock ? 'danger' : dev.isOn ? 'success' : 'neutral'
                    }
                  >
                    {dev.safetyLock
                      ? 'KHÓA E-STOP'
                      : dev.isOn
                      ? 'ĐANG CHẠY'
                      : 'ĐANG DỪNG'}
                  </Badge>
                </div>
              ))}
            </div>
          </Card>

          {/* Latest Alerts for Manager */}
          <Card
            title="Sự kiện &amp; Cảnh báo cần lưu ý"
            action={
              <button
                type="button"
                onClick={() => navigate('/environment?tab=alerts')}
                className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline"
              >
                Lịch sử (5 phút/50 lần)
              </button>
            }
          >
            <div className="space-y-2.5">
              {alerts.slice(0, 4).map((alt) => (
                <div
                  key={alt.id}
                  className="rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800/80 dark:bg-slate-950/60 p-3 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <Badge
                      variant={
                        alt.level === 'critical'
                          ? 'danger'
                          : alt.level === 'warning'
                          ? 'warning'
                          : 'info'
                      }
                    >
                      {alt.source}
                    </Badge>
                    <span className="font-mono text-[10px] text-slate-500">
                      {formatTime(alt.timestamp)}
                    </span>
                  </div>
                  <p className="mt-1.5 leading-relaxed text-slate-700 dark:text-slate-300">
                    {alt.message}
                  </p>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
