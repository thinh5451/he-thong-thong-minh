import React from 'react';
import { useGarden } from '@/app/GardenContext';
import { CAMERA_MODES } from '@/constants/pestCatalog';
import { ModeSwitcherBar } from '@/features/pest-detection/components/ModeSwitcherBar';
import { CameraFeedViewport } from '@/features/camera/components/CameraFeedViewport';
import { ImageUploadAnalyzer } from '@/features/pest-detection/components/ImageUploadAnalyzer';
import { PestAnalysisResult } from '@/features/pest-detection/components/PestAnalysisResult';
import { ModelMetricsPanel } from '@/features/pest-detection/components/ModelMetricsPanel';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { formatTime } from '@/utils/formatters';

export function PestDetectionPage() {
  const {
    activeCamera,
    updateCameraConfig,
    cameraMode,
    setCameraMode,
    currentTelemetry,
    latestPestScan,
    pestScans,
    isScanningPest,
    runPestDetection,
  } = useGarden();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">
          Camera &amp; AI Nhận diện Sâu Bệnh
        </h1>
      </div>

      <ModeSwitcherBar
        cameraMode={cameraMode}
        onChangeMode={setCameraMode}
        onRunScenario={(scenarioId) => {
          setCameraMode(CAMERA_MODES.PEST_DETECTION);
          runPestDetection({ scenarioId });
        }}
        isScanning={isScanningPest}
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="space-y-6 xl:col-span-7">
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
          />

          <ImageUploadAnalyzer
            onAnalyzeImage={(dataUrl) => {
              setCameraMode(CAMERA_MODES.PEST_DETECTION);
              runPestDetection({ imageDataUrl: dataUrl });
            }}
            isScanning={isScanningPest}
            lastScan={latestPestScan}
          />
        </div>

        <div className="space-y-6 xl:col-span-5">
          <PestAnalysisResult scan={latestPestScan} />

          <ModelMetricsPanel />

          <Card title="Nhật ký nhận diện sâu bệnh" subtitle="Các lần quét gần đây">
            <div className="max-h-64 space-y-2.5 overflow-y-auto pr-1">
              {pestScans.map((item) => {
                const healthy = item.primaryPest?.id === 'healthy';
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800/80 dark:bg-slate-950/60 px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-200">
                        {item.primaryPest?.name}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {formatTime(item.timestamp)} · {item.inferenceMs}ms
                      </p>
                    </div>
                    <Badge variant={healthy ? 'success' : 'danger'}>
                      {item.confidence}%
                    </Badge>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
