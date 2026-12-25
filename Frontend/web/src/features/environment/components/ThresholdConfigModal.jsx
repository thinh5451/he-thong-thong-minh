import React, { useEffect, useState } from 'react';
import { Modal } from '@/components/ui/Modal';

export function ThresholdConfigModal({
  isOpen,
  onClose,
  sensorMeta,
  currentThreshold,
  onSave,
}) {
  const [form, setForm] = useState(currentThreshold || {});

  useEffect(() => {
    if (currentThreshold) setForm(currentThreshold);
  }, [currentThreshold, isOpen]);

  if (!sensorMeta || !currentThreshold) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    onSave(sensorMeta.key, {
      min: Number(form.min),
      optimalMin: Number(form.optimalMin),
      optimalMax: Number(form.optimalMax),
      max: Number(form.max),
    });
    onClose();
  };

  const inputClass =
    'w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-white';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Cấu hình ngưỡng: ${sensorMeta.label}`}
      subtitle={`Đơn vị đo: ${sensorMeta.unit} · Dùng cho cảnh báo và Web HMI`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">
              Ngưỡng tối thiểu (Min)
            </label>
            <input
              type="number"
              step="any"
              value={form.min ?? ''}
              onChange={(e) => setForm({ ...form, min: e.target.value })}
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">
              Ngưỡng tối đa (Max)
            </label>
            <input
              type="number"
              step="any"
              value={form.max ?? ''}
              onChange={(e) => setForm({ ...form, max: e.target.value })}
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-emerald-600 dark:text-emerald-400">
              Tối ưu dưới (Optimal Min)
            </label>
            <input
              type="number"
              step="any"
              value={form.optimalMin ?? ''}
              onChange={(e) => setForm({ ...form, optimalMin: e.target.value })}
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-emerald-600 dark:text-emerald-400">
              Tối ưu trên (Optimal Max)
            </label>
            <input
              type="number"
              step="any"
              value={form.optimalMax ?? ''}
              onChange={(e) => setForm({ ...form, optimalMax: e.target.value })}
              className={inputClass}
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Hủy
          </button>
          <button
            type="submit"
            className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-emerald-400"
          >
            Lưu cấu hình
          </button>
        </div>
      </form>
    </Modal>
  );
}
