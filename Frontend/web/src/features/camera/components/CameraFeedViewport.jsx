import React, { useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, ScanSearch, Video, WifiOff } from 'lucide-react';
import { BoundingBoxOverlay } from '@/features/camera/components/BoundingBoxOverlay';
import { CAMERA_MODES } from '@/constants/pestCatalog';
import { Badge } from '@/components/ui/Badge';

/**
 * Component hiển thị Camera đa nguồn:
 * - 'simulated': Canvas mô phỏng vườn cây thời gian thực (luôn hoạt động, chụp snapshot thật)
 * - 'webcam': WebRTC getUserMedia từ webcam máy tính
 * - 'stream': URL MJPEG/HTTP từ ESP32-CAM hoặc IP Camera
 */
export function CameraFeedViewport({
  camera,
  cameraMode = CAMERA_MODES.MONITORING,
  detections = [],
  telemetry = {},
  isScanning = false,
  onCaptureFrame,
  onChangeSourceType,
  compact = false,
}) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const imgRef = useRef(null);

  const [webcamError, setWebcamError] = useState(null);
  const [streamError, setStreamError] = useState(false);

  const sourceType = camera?.sourceType || 'simulated';

  // Handle Webcam WebRTC stream
  useEffect(() => {
    if (sourceType !== 'webcam') {
      setWebcamError(null);
      return undefined;
    }

    let mediaStream = null;
    let cancelled = false;

    async function startWebcam() {
      try {
        setWebcamError(null);
        mediaStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (!cancelled && videoRef.current) {
          videoRef.current.srcObject = mediaStream;
        }
      } catch (err) {
        if (!cancelled) {
          setWebcamError(
            err?.message || 'Không thể truy cập Webcam. Vui lòng cấp quyền Camera trên trình duyệt.'
          );
        }
      }
    }

    startWebcam();

    return () => {
      cancelled = true;
      if (mediaStream) {
        mediaStream.getTracks().forEach((track) => track.stop());
      }
    };
  }, [sourceType]);

  // Handle Simulated Live Smart Garden Canvas
  useEffect(() => {
    if (sourceType !== 'simulated') return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    let animId;
    let tick = 0;

    const drawGardenFrame = () => {
      tick += 0.03;
      const w = canvas.width;
      const h = canvas.height;

      // Greenhouse background gradient
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#071c15');
      bg.addColorStop(0.55, '#0b291e');
      bg.addColorStop(1, '#131d17');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Subtle greenhouse grid
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.07)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx < w; gx += 48) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }
      for (let gy = 0; gy < h; gy += 48) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
        ctx.stroke();
      }

      // Draw soil / hydroponic bed
      ctx.fillStyle = '#1b1410';
      ctx.fillRect(0, h * 0.78, w, h * 0.22);
      ctx.fillStyle = 'rgba(16, 185, 129, 0.18)';
      ctx.fillRect(0, h * 0.77, w, 3);

      // Draw 3 stylized animated plants
      const plantPositions = [w * 0.24, w * 0.5, w * 0.76];
      plantPositions.forEach((px, idx) => {
        const sway = Math.sin(tick + idx * 1.4) * 5;
        const baseY = h * 0.78;

        // Stem
        ctx.strokeStyle = '#15803d';
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(px, baseY);
        ctx.quadraticCurveTo(px + sway * 0.5, baseY - 90, px + sway, baseY - 170);
        ctx.stroke();

        // Leaves
        const leafOffsets = [
          { dx: -48, dy: -70, rot: -0.5, rx: 42, ry: 20 },
          { dx: 48, dy: -90, rot: 0.5, rx: 44, ry: 21 },
          { dx: -42, dy: -130, rot: -0.4, rx: 38, ry: 18 },
          { dx: 40, dy: -148, rot: 0.4, rx: 36, ry: 17 },
          { dx: 0, dy: -182, rot: 0, rx: 30, ry: 18 },
        ];

        leafOffsets.forEach((lf, lIdx) => {
          ctx.save();
          ctx.translate(px + sway * 0.7 + lf.dx, baseY + lf.dy);
          ctx.rotate(lf.rot + sway * 0.008);

          const leafGrad = ctx.createLinearGradient(-lf.rx, 0, lf.rx, 0);
          leafGrad.addColorStop(0, '#16a34a');
          leafGrad.addColorStop(1, '#4ade80');
          ctx.fillStyle = leafGrad;

          ctx.beginPath();
          ctx.ellipse(0, 0, lf.rx, lf.ry, 0, 0, Math.PI * 2);
          ctx.fill();

          // Leaf vein
          ctx.strokeStyle = 'rgba(220, 252, 231, 0.35)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(-lf.rx * 0.7, 0);
          ctx.lineTo(lf.rx * 0.7, 0);
          ctx.stroke();

          // Simulated pest/disease spot on middle plant in Pest Detection mode
          if (cameraMode === CAMERA_MODES.PEST_DETECTION && idx === 1 && lIdx === 1) {
            ctx.fillStyle = 'rgba(234, 88, 12, 0.85)';
            ctx.beginPath();
            ctx.arc(-8, -3, 6, 0, Math.PI * 2);
            ctx.arc(10, 4, 4.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#fde047';
            ctx.lineWidth = 1.2;
            ctx.stroke();
          }

          ctx.restore();
        });
      });

      // Ambient light beam if lightLux high
      const lux = Number(telemetry?.lightLux) || 12000;
      const beamAlpha = Math.min(0.16, lux / 150000);
      const sunGrad = ctx.createRadialGradient(w * 0.82, 20, 10, w * 0.7, h * 0.3, w * 0.65);
      sunGrad.addColorStop(0, `rgba(250, 204, 21, ${beamAlpha})`);
      sunGrad.addColorStop(1, 'rgba(250, 204, 21, 0)');
      ctx.fillStyle = sunGrad;
      ctx.fillRect(0, 0, w, h);

      animId = requestAnimationFrame(drawGardenFrame);
    };

    animId = requestAnimationFrame(drawGardenFrame);
    return () => cancelAnimationFrame(animId);
  }, [sourceType, cameraMode, telemetry?.lightLux]);

  const handleCapture = () => {
    if (!onCaptureFrame) return;

    if (sourceType === 'simulated' && canvasRef.current) {
      onCaptureFrame(canvasRef.current.toDataURL('image/jpeg', 0.9));
      return;
    }

    if (sourceType === 'webcam' && videoRef.current) {
      const video = videoRef.current;
      const offscreen = document.createElement('canvas');
      offscreen.width = video.videoWidth || 640;
      offscreen.height = video.videoHeight || 360;
      const ctx = offscreen.getContext('2d');
      ctx.drawImage(video, 0, 0, offscreen.width, offscreen.height);
      onCaptureFrame(offscreen.toDataURL('image/jpeg', 0.9));
      return;
    }

    onCaptureFrame(null);
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-950">
      {/* Camera Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900/80 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Badge variant="success" dot>
            LIVE
          </Badge>
          <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
            {camera?.name || 'CAM-01'}
          </span>
          <span className="hidden font-mono text-[11px] text-slate-500 sm:inline">
            {camera?.resolution} · {camera?.fps} FPS
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onChangeSourceType && (
            <div className="flex rounded-lg border border-slate-300 bg-white dark:border-slate-800 dark:bg-slate-950 p-0.5 text-[11px]">
              {[
                { id: 'simulated', label: 'Mô phỏng' },
                { id: 'webcam', label: 'Webcam' },
                { id: 'stream', label: 'ESP32 / IP' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setStreamError(false);
                    onChangeSourceType(opt.id);
                  }}
                  className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                    sourceType === opt.id
                      ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {onCaptureFrame && (
            <button
              type="button"
              disabled={isScanning}
              onClick={handleCapture}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {isScanning ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Camera className="h-3.5 w-3.5" />
              )}
              {isScanning ? 'Đang quét AI...' : 'Chụp & Quét AI'}
            </button>
          )}
        </div>
      </div>

      {/* Viewport Frame */}
      <div
        className={`relative w-full overflow-hidden bg-slate-950 ${
          compact ? 'aspect-video max-h-[280px]' : 'aspect-video'
        }`}
      >
        {sourceType === 'simulated' && (
          <canvas
            ref={canvasRef}
            width={960}
            height={540}
            className="h-full w-full object-cover"
          />
        )}

        {sourceType === 'webcam' && (
          <>
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="h-full w-full object-cover"
            />
            {webcamError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/90 p-6 text-center">
                <Video className="h-8 w-8 text-amber-400" />
                <p className="mt-2 text-xs font-medium text-slate-200">{webcamError}</p>
              </div>
            )}
          </>
        )}

        {sourceType === 'stream' && (
          <>
            {!streamError ? (
              <img
                ref={imgRef}
                src={camera?.streamUrl}
                alt={camera?.name}
                onError={() => setStreamError(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950 p-6 text-center">
                <WifiOff className="h-8 w-8 text-rose-400" />
                <p className="mt-2 text-xs font-semibold text-slate-200">
                  Không kết nối được luồng stream: {camera?.streamUrl}
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  Kiểm tra địa chỉ ESP32-CAM / RTSP-HTTP hoặc chuyển sang nguồn Mô phỏng / Webcam.
                </p>
              </div>
            )}
          </>
        )}

        {/* AI Scanline animation when in Pest Detection mode */}
        {cameraMode === CAMERA_MODES.PEST_DETECTION && (
          <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-violet-500/20 to-transparent animate-scanline" />
        )}

        {/* AI Bounding Boxes */}
        <BoundingBoxOverlay
          detections={detections}
          visible={cameraMode === CAMERA_MODES.PEST_DETECTION}
        />

        {/* Bottom HUD */}
        <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 rounded-lg bg-slate-950/75 px-2.5 py-1 text-[11px] backdrop-blur-md">
            <ScanSearch className="h-3.5 w-3.5 text-violet-400" />
            <span className="font-medium text-slate-200">
              Mode:{' '}
              {cameraMode === CAMERA_MODES.PEST_DETECTION
                ? 'Nhận diện sâu bệnh (AI)'
                : 'Giám sát sinh trưởng'}
            </span>
          </div>

          <div className="rounded-lg bg-slate-950/75 px-2.5 py-1 font-mono text-[11px] text-slate-300 backdrop-blur-md">
            T: {telemetry?.temperature ?? '--'}°C · Ẩm đất: {telemetry?.soilMoisture ?? '--'}%
          </div>
        </div>
      </div>
    </div>
  );
}
