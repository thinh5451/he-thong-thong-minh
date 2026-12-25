import React, { useState } from 'react';
import { Camera, VideoOff } from 'lucide-react';
import { HMI_ENV } from '@/config/hmiDefaults';

export function CameraPanel() {
  const [streamError, setStreamError] = useState(false);
  const streamUrl =
    HMI_ENV.CAMERA_STREAM_URL ||
    'http://192.168.69.103:8000/api/v1/camera/usb/stream?camera_index=1&fps=12';

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Camera className="h-4 w-4 text-emerald-500" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Camera giám sát trực tiếp
          </h2>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-500">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
          LIVE
        </span>
      </div>

      <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-950 dark:border-slate-800">
        {!streamError ? (
          <img
            src={streamUrl}
            alt="Camera vườn"
            onError={() => setStreamError(true)}
            onLoad={() => setStreamError(false)}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-center text-slate-400">
            <VideoOff className="h-8 w-8 text-slate-500" />
            <p className="text-xs font-semibold text-slate-300">
              Không kết nối được luồng Camera
            </p>
            <button
              type="button"
              onClick={() => setStreamError(false)}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700"
            >
              Thử lại
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
