import React, { useEffect, useState } from 'react';
import { ENV } from '@/config/env';
import { useSearchParams } from 'react-router-dom';
import {
  CheckCheck,
  Clock,
  Download,
  PlusCircle,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { useGarden } from '@/app/GardenContext';
import { HISTORY_CONFIG } from '@/config/gardenDefaults';
import { SENSOR_METADATA } from '@/constants/sensorTypes';
import { Card } from '@/components/ui/Card';
import { RadialGauge } from '@/components/ui/RadialGauge';
import { TrendChart } from '@/components/ui/TrendChart';
import { DataTable } from '@/components/ui/DataTable';
import { Badge } from '@/components/ui/Badge';
import { ThresholdConfigModal } from '@/features/environment/components/ThresholdConfigModal';
import { exportToCsv } from '@/services/exportService';
import { formatDateTime, getSensorHealthStatus } from '@/utils/formatters';

function formatCountdown(targetMs) {
  const diffSec = Math.max(0, Math.ceil((targetMs - Date.now()) / 1000));
  const m = Math.floor(diffSec / 60);
  const s = diffSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function EnvironmentPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') === 'alerts' ? 'alerts' : 'sensors';

  const {
    activeZone,
    currentTelemetry,
    activeHistory,
    activeLiveSeries,
    thresholds,
    updateSensorThreshold,
    nextHistorySyncAt,
    recordHistorySnapshotNow,
    clearMonitoringHistory,
    alerts,
    unreadAlertsCount,
    acknowledgeAlert,
    acknowledgeAllAlerts,
    clearAlertsHistory,
  } = useGarden();

  const [editingSensor, setEditingSensor] = useState(null);
  const [pumpHistory, setPumpHistory] = useState([]);

  useEffect(() => {
    const loadPumpHistory = () => {
      fetch(
        `${ENV.API_BASE_URL}/actions/history?device_code=${encodeURIComponent(
          ENV.DEFAULT_DEVICE_CODE
        )}&limit=30`
      )
        .then((r) => (r.ok ? r.json() : []))
        .then((rows) => {
          if (Array.isArray(rows)) setPumpHistory(rows);
        })
        .catch(() => {});
    };
    loadPumpHistory();
    const timer = setInterval(loadPumpHistory, 10000);
    return () => clearInterval(timer);
  }, []);

  const chartData = activeHistory.length > 0 ? activeHistory : activeLiveSeries;
  const [historyTab, setHistoryTab] = useState(initialTab); // 'sensors' | 'alerts'
  const [alertFilter, setAlertFilter] = useState('all');
  const [countdown, setCountdown] = useState(() => formatCountdown(nextHistorySyncAt));

  useEffect(() => {
    const tParam = searchParams.get('tab');
    if (tParam === 'alerts' || tParam === 'sensors') {
      setHistoryTab(tParam);
    }
  }, [searchParams]);

  useEffect(() => {
    const timer = setInterval(() => {
      setCountdown(formatCountdown(nextHistorySyncAt));
    }, 1000);
    return () => clearInterval(timer);
  }, [nextHistorySyncAt]);

  const switchHistoryTab = (tab) => {
    setHistoryTab(tab);
    setSearchParams({ tab });
  };

  const handleExportCsv = () => {
    if (historyTab === 'alerts') {
      const rows = filteredAlerts.map((a) => ({
        ThoiGian: formatDateTime(a.timestamp),
        MucDo: a.level,
        Nguon: a.source,
        NoiDung: a.message,
        TrangThai: a.acknowledged ? 'Da xu ly' : 'Chua doc',
      }));
      exportToCsv('cai_be_xanh_canh_bao.csv', rows);
      return;
    }

    const rows = [...activeHistory].reverse().map((row) => ({
      ThoiGian: formatDateTime(row.timestamp),
      VungTrong: activeZone.name,
      NhietDo_C: row.temperature,
      DoAmKK_Pct: row.airHumidity,
      DoAmDat_Pct: row.soilMoisture,
      AnhSang_Lux: row.lightLux,
    }));
    exportToCsv(`lich_su_giam_sat_${activeZone.id}.csv`, rows);
  };

  const sensorColumns = [
    {
      key: 'timestamp',
      title: 'Thời gian (5 phút/lần)',
      render: (r) => (
        <span className="font-mono text-slate-500 dark:text-slate-400">
          {formatDateTime(r.timestamp)}
        </span>
      ),
    },
    {
      key: 'temperature',
      title: 'Nhiệt độ',
      render: (r) => (
        <span className="font-mono text-orange-600 dark:text-orange-300">
          {r.temperature} °C
        </span>
      ),
    },
    {
      key: 'airHumidity',
      title: 'Ẩm không khí',
      render: (r) => (
        <span className="font-mono text-sky-600 dark:text-sky-300">
          {r.airHumidity} %
        </span>
      ),
    },
    {
      key: 'soilMoisture',
      title: 'Ẩm đất',
      render: (r) => (
        <span className="font-mono text-emerald-600 dark:text-emerald-300">
          {r.soilMoisture} %
        </span>
      ),
    },
    {
      key: 'lightLux',
      title: 'Ánh sáng',
      render: (r) => (
        <span className="font-mono text-amber-600 dark:text-amber-300">
          {Number(r.lightLux).toLocaleString('vi-VN')} lux
        </span>
      ),
    },
  ];

  const filteredAlerts =
    alertFilter === 'all' ? alerts : alerts.filter((a) => a.level === alertFilter);

  const alertColumns = [
    {
      key: 'timestamp',
      title: 'Thời gian',
      render: (r) => (
        <span className="font-mono text-slate-500 dark:text-slate-400">
          {formatDateTime(r.timestamp)}
        </span>
      ),
    },
    {
      key: 'level',
      title: 'Mức độ',
      render: (r) => (
        <Badge
          variant={
            r.level === 'critical'
              ? 'danger'
              : r.level === 'warning'
              ? 'warning'
              : 'info'
          }
        >
          {r.level.toUpperCase()}
        </Badge>
      ),
    },
    {
      key: 'source',
      title: 'Phân hệ',
      render: (r) => (
        <span className="font-medium text-slate-900 dark:text-slate-200">{r.source}</span>
      ),
    },
    {
      key: 'message',
      title: 'Nội dung sự kiện',
      render: (r) => (
        <span className="whitespace-normal text-slate-700 dark:text-slate-300">
          {r.message}
        </span>
      ),
    },
    {
      key: 'action',
      title: 'Trạng thái',
      render: (r) =>
        r.acknowledged ? (
          <Badge variant="success">Đã xử lý</Badge>
        ) : (
          <button
            type="button"
            onClick={() => acknowledgeAlert(r.id)}
            className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
          >
            Xác nhận
          </button>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Giám sát Môi trường &amp; Lịch sử Vườn Cải Bẹ Xanh
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {activeZone.name} · Chu kỳ ghi lịch sử: <strong className="text-emerald-600 dark:text-emerald-400">5 phút/lần</strong> · Tự động xóa làm mới khi đủ{' '}
            <strong className="text-slate-800 dark:text-slate-200">{HISTORY_CONFIG.MAX_ENTRIES} lần</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
            <Clock className="h-3.5 w-3.5 text-emerald-500" />
            Lần lưu tiếp theo: <span className="font-mono font-semibold">{countdown}</span>
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-emerald-500/40 dark:hover:text-white"
          >
            <Download className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            Xuất CSV
          </button>
        </div>
      </div>

      {/* Live Radial Gauges + Threshold Edit */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {SENSOR_METADATA.map((meta) => {
          const val = currentTelemetry[meta.key];
          const th = thresholds[meta.key];
          const health = getSensorHealthStatus(val, th);

          return (
            <Card
              key={meta.key}
              title={meta.label}
              subtitle={`Tối ưu cho Cải bẹ xanh: ${th.optimalMin} – ${th.optimalMax} ${meta.unit}`}
              action={
                <button
                  type="button"
                  onClick={() => setEditingSensor(meta)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <SlidersHorizontal className="h-3 w-3" />
                  Ngưỡng
                </button>
              }
            >
              <div className="flex items-center justify-between gap-4">
                <RadialGauge
                  value={val}
                  min={meta.minScale}
                  max={meta.maxScale}
                  unit={meta.unit}
                  color={meta.color}
                />

                <div className="flex-1 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Trạng thái:</span>
                    <Badge
                      variant={
                        health === 'normal'
                          ? 'success'
                          : health === 'warning'
                          ? 'warning'
                          : 'danger'
                      }
                    >
                      {health === 'normal'
                        ? 'Đạt chuẩn'
                        : health === 'warning'
                        ? 'Cận ngưỡng'
                        : 'Bất thường'}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Giới hạn Min:</span>
                    <span className="font-mono text-slate-800 dark:text-slate-200">
                      {th.min} {meta.unit}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Giới hạn Max:</span>
                    <span className="font-mono text-slate-800 dark:text-slate-200">
                      {th.max} {meta.unit}
                    </span>
                  </div>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Multi-series Trend Charts (based on 5-minute history) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title="Biểu đồ Nhiệt độ &amp; Độ ẩm (theo lịch sử 5 phút/lần)">
          <TrendChart
            data={chartData}
            series={[
              { key: 'temperature', label: 'Nhiệt độ (°C)', color: '#fb923c' },
              { key: 'airHumidity', label: 'Ẩm KK (%)', color: '#38bdf8' },
              { key: 'soilMoisture', label: 'Ẩm đất (%)', color: '#34d399' },
            ]}
          />
        </Card>

        <Card title="Biểu đồ Cường độ Ánh sáng (Lux)">
          <TrendChart
            data={chartData}
            series={[{ key: 'lightLux', label: 'Ánh sáng (lux)', color: '#facc15' }]}
          />
        </Card>
      </div>

      {/* Consolidated History & Alerts section right inside Monitoring */}
      <Card
        title="Lịch sử Giám sát &amp; Nhật ký Cảnh báo"
        subtitle={
          historyTab === 'sensors'
            ? `Đang lưu ${activeHistory.length}/${HISTORY_CONFIG.MAX_ENTRIES} lần (cập nhật mỗi 5 phút, tự xóa khi đủ 50 lần)`
            : `Đang lưu ${alerts.length}/${HISTORY_CONFIG.MAX_ENTRIES} cảnh báo (tự xóa khi đủ 50 lần)`
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            {/* Switch between Sensor History & Alerts Log */}
            <div className="flex gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs dark:border-slate-800 dark:bg-slate-950">
              <button
                type="button"
                onClick={() => switchHistoryTab('sensors')}
                className={`rounded-lg px-3 py-1 font-semibold transition-colors ${
                  historyTab === 'sensors'
                    ? 'bg-white text-emerald-700 shadow-sm dark:bg-emerald-500/20 dark:text-emerald-300'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Lịch sử cảm biến ({activeHistory.length}/{HISTORY_CONFIG.MAX_ENTRIES})
              </button>
              <button
                type="button"
                onClick={() => switchHistoryTab('alerts')}
                className={`rounded-lg px-3 py-1 font-semibold transition-colors ${
                  historyTab === 'alerts'
                    ? 'bg-white text-rose-700 shadow-sm dark:bg-rose-500/20 dark:text-rose-300'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Cảnh báo &amp; Sự kiện ({unreadAlertsCount > 0 ? `${unreadAlertsCount} mới` : alerts.length})
              </button>
            </div>
          </div>
        }
      >
        {historyTab === 'sensors' ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Hệ thống tự động ghi mẫu cảm biến <strong>5 phút/lần</strong> và tự reset vòng lịch sử khi chạm mốc <strong>50 lần</strong>.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => recordHistorySnapshotNow()}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
                >
                  <PlusCircle className="h-3.5 w-3.5" />
                  Ghi mẫu ngay
                </button>
                <button
                  type="button"
                  onClick={clearMonitoringHistory}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Xóa lịch sử
                </button>
              </div>
            </div>
            <DataTable
              columns={sensorColumns}
              rows={[...activeHistory].reverse()}
              emptyText="Lịch sử trống — hệ thống sẽ tự ghi nhận bản ghi tiếp theo sau tối đa 5 phút."
            />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs dark:border-slate-800 dark:bg-slate-950">
                {[
                  { id: 'all', label: 'Tất cả' },
                  { id: 'critical', label: 'Khẩn cấp' },
                  { id: 'warning', label: 'Cảnh báo' },
                  { id: 'info', label: 'Thông tin' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setAlertFilter(tab.id)}
                    className={`rounded-lg px-2.5 py-1 font-medium ${
                      alertFilter === tab.id
                        ? 'bg-white text-emerald-700 shadow-sm dark:bg-emerald-500/20 dark:text-emerald-300'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={acknowledgeAllAlerts}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <CheckCheck className="h-3.5 w-3.5 text-emerald-500" />
                  Đọc tất cả
                </button>
                <button
                  type="button"
                  onClick={clearAlertsHistory}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Xóa nhật ký
                </button>
              </div>
            </div>
            <DataTable
              columns={alertColumns}
              rows={filteredAlerts}
              emptyText="Không có cảnh báo nào trong chu kỳ hiện tại."
            />
          </div>
        )}
      </Card>

      {/* Pump & Actuator Action History */}
      <Card title="Lịch sử Bơm &amp; Điều khiển Thiết bị (30 lệnh gần nhất)">
        {pumpHistory.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Chưa có lịch sử bật/tắt bơm hoặc quạt.
          </p>
        ) : (
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {pumpHistory.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950/60"
              >
                <div className="flex items-center gap-2">
                  <Badge variant={item.action === 'on' ? 'success' : 'neutral'}>
                    {item.actuator} · {item.action?.toUpperCase()}
                  </Badge>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {item.intensity != null ? `${item.intensity}%` : ''}
                    {item.duration_sec ? ` · ${item.duration_sec}s` : ''}
                  </span>
                  {item.reason && (
                    <span className="text-slate-500 dark:text-slate-400">
                      — {item.reason}
                    </span>
                  )}
                </div>
                <span className="font-mono text-[11px] text-slate-400">
                  {formatDateTime(item.created_at)}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>

      <ThresholdConfigModal
        isOpen={Boolean(editingSensor)}
        onClose={() => setEditingSensor(null)}
        sensorMeta={editingSensor}
        currentThreshold={editingSensor ? thresholds[editingSensor.key] : null}
        onSave={updateSensorThreshold}
      />
    </div>
  );
}
