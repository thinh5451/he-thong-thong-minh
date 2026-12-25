import React, { useState } from 'react';
import { Camera, Link2, Save, ScanSearch, Sprout } from 'lucide-react';
import { useGarden } from '@/app/GardenContext';
import { CAMERA_MODES } from '@/constants/pestCatalog';
import { CameraFeedViewport } from '@/features/camera/components/CameraFeedViewport';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { formatTime } from '@/utils/formatters';

export function CameraMonitoringPage() {
  const {
    cameras,
    activeCamera,
    updateCameraConfig,
    cameraMode,
    setCameraMode,
    currentTelemetry,
    latestPestScan,
    isScanningPest,
    runPestDetection,
    pestScans,
  } = useGarden();

  const [streamInput, setStreamInput] = useState(activeCamera?.streamUrl || '');

  const handleSaveStreamUrl = (e) => {
    e.preventDefault();
    if (!activeCamera) return;
    updateCameraConfig(activeCamera.id, { streamUrl: streamInput, sourceType: 'stream' });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Camera Giám sát Cải bẹ xanh
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Xem luồng video trực tiếp từ ESP32-CAM / Webcam, chuyển đổi chế độ giám sát và quét AI.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-1">
          <button
            type="button"
            onClick={() => setCameraMode(CAMERA_MODES.MONITORING)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
              cameraMode === CAMERA_MODES.MONITORING
                ? 'bg-emerald-500 text-white dark:text-slate-950 font-semibold'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            <Sprout className="h-3.5 w-3.5" />
            Giám sát sinh trưởng
          </button>
          <button
            type="button"
            onClick={() => setCameraMode(CAMERA_MODES.PEST_DETECTION)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
              cameraMode === CAMERA_MODES.PEST_DETECTION
                ? 'bg-violet-600 dark:bg-violet-500 text-white font-semibold'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            <ScanSearch className="h-3.5 w-3.5" />
            Mode Nhận diện sâu bệnh
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2 space-y-4">
          <CameraFeedViewport
            camera={activeCamera}
            cameraMode={cameraMode}
            detections={latestPestScan?.detections || []}
            telemetry={currentTelemetry}
            isScanning={isScanningPest}
            onCaptureFrame={(img) => runPestDetection({ imageDataUrl: img })}
            onChangeSourceType={(sourceType) =>
              updateCameraConfig(activeCamera.id, { sourceType })
            }
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {cameras.map((cam) => (
              <div
                key={cam.id}
                className="flex items-center justify-between rounded-xl border border-emerald-300 bg-emerald-50/70 p-3 dark:border-emerald-500/60 dark:bg-emerald-500/10"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {cam.name}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                    {cam.resolution} · {cam.fps}fps · Đối tượng: Cải bẹ xanh
                  </p>
                </div>
                <Camera className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-6">
          <Card
            title="Cấu hình nguồn Stream"
            subtitle="Hỗ trợ ESP32-CAM MJPEG, IP Cam RTSP-HTTP"
          >
            <form onSubmit={handleSaveStreamUrl} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Stream URL ({activeCamera?.id})
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Link2 className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      type="url"
                      value={streamInput}
                      onChange={(e) => setStreamInput(e.target.value)}
                      placeholder="http://192.168.1.50:81/stream"
                      className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 rounded-xl bg-slate-800 px-3 py-2 text-xs font-medium text-white hover:bg-slate-700"
                  >
                    <Save className="h-3.5 w-3.5" />
                    Lưu
                  </button>
                </div>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Mẹo khi bảo vệ đồ án: chọn <strong className="text-slate-800 dark:text-slate-200">Webcam</strong> để
                đưa lá cải bẹ xanh thật trước camera hoặc dùng <strong className="text-slate-800 dark:text-slate-200">Mô phỏng</strong> để kiểm thử bounding box.
              </p>
            </form>
          </Card>

          <Card title="Kết quả AI gần nhất" subtitle="Lịch sử quét khung hình">
            <div className="space-y-3">
              {pestScans.slice(0, 4).map((scan) => (
                <div
                  key={scan.id}
                  className="rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800/80 dark:bg-slate-950/60 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      {scan.primaryPest?.name}
                    </span>
                    <Badge
                      variant={
                        scan.primaryPest?.id === 'healthy' ? 'success' : 'warning'
                      }
                    >
                      {scan.confidence}%
                    </Badge>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {formatTime(scan.timestamp)} · {scan.inferenceMs}ms · {scan.modelName}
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
