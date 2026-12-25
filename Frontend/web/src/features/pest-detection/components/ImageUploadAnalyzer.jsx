import React, { useRef, useState } from 'react';
import { ImagePlus, RefreshCw, ScanSearch, Trash2 } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { BoundingBoxOverlay } from '@/features/camera/components/BoundingBoxOverlay';

export function ImageUploadAnalyzer({ onAnalyzeImage, isScanning, lastScan }) {
  const inputRef = useRef(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [fileName, setFileName] = useState('');

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setPreviewUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleClear = () => {
    setPreviewUrl(null);
    setFileName('');
    if (inputRef.current) inputRef.current.value = '';
  };

  return (
    <Card
      title="Phân tích ảnh lá Cải bẹ xanh tải lên"
      subtitle="Upload ảnh thực tế (JPG/PNG) để mô hình AI khoanh vùng và chẩn đoán sâu bệnh"
      action={
        previewUrl && (
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Xóa ảnh
          </button>
        )
      }
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
      />

      {!previewUrl ? (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="flex h-56 w-full flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 dark:border-slate-800 dark:bg-slate-950/60 p-6 text-center transition-colors hover:border-violet-400 hover:bg-slate-100 dark:hover:border-violet-500/50 dark:hover:bg-slate-900/70"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-100 text-violet-600 dark:bg-violet-500/15 dark:text-violet-400">
            <ImagePlus className="h-6 w-6" />
          </div>
          <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-200">
            Chọn ảnh lá Cải bẹ xanh để chẩn đoán AI
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Hỗ trợ JPG, PNG, WEBP · Ảnh sẽ được gửi qua AI Inference Engine
          </p>
        </button>
      ) : (
        <div className="space-y-4">
          <div className="relative aspect-video overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950">
            <img
              src={previewUrl}
              alt={fileName}
              className="h-full w-full object-contain"
            />
            {lastScan?.imageSnapshot === previewUrl && (
              <BoundingBoxOverlay detections={lastScan.detections} visible />
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="truncate text-xs text-slate-500 dark:text-slate-400">
              Tệp: {fileName}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Đổi ảnh khác
              </button>
              <button
                type="button"
                disabled={isScanning}
                onClick={() => onAnalyzeImage(previewUrl)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 dark:bg-violet-500 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500 dark:hover:bg-violet-400 disabled:opacity-50"
              >
                {isScanning ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ScanSearch className="h-3.5 w-3.5" />
                )}
                {isScanning ? 'Đang phân tích...' : 'Chạy AI Nhận diện'}
              </button>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
