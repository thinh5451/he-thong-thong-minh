import React, { useState } from 'react';
import { CheckCircle2, Save, Server, SlidersHorizontal } from 'lucide-react';
import { HMI_SENSORS } from '@/config/hmiDefaults';
import { useHmi } from '@/context/HmiContext';

export function ThresholdPanel() {
  const {
    thresholds,
    updateThreshold,
    connectionMode,
    setConnectionMode,
    endpoints,
    setEndpoints,
  } = useHmi();

  const [drafts, setDrafts] = useState(thresholds);
  const [savedKey, setSavedKey] = useState(null);

  const handleSaveSensor = (key) => {
    const d = drafts[key];
    updateThreshold(key, {
      min: Number(d.min),
      optimalMin: Number(d.optimalMin),
      optimalMax: Number(d.optimalMax),
      max: Number(d.max),
    });
    setSavedKey(key);
    setTimeout(() => setSavedKey(null), 1800);
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Threshold Configuration */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/80 lg:col-span-12">
        <div className="flex items-center gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
          <SlidersHorizontal className="h-4 w-4 text-emerald-500" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Cấu hình Ngưỡng Vận hành HMI (Cải bẹ xanh)
          </h2>
        </div>

        <div className="mt-4 space-y-3">
          {HMI_SENSORS.map((s) => {
            const d = drafts[s.key];
            return (
              <div
                key={s.key}
                className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60"
              >
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    {s.label} ({s.unit})
                  </span>
                  <button
                    type="button"
                    onClick={() => handleSaveSensor(s.key)}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
                  >
                    {savedKey === s.key ? (
                      <>
                        <CheckCircle2 className="h-3 w-3" /> Đã lưu
                      </>
                    ) : (
                      <>
                        <Save className="h-3 w-3" /> Lưu
                      </>
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {[
                    { field: 'min', label: 'Min' },
                    { field: 'optimalMin', label: 'Chuẩn dưới' },
                    { field: 'optimalMax', label: 'Chuẩn trên' },
                    { field: 'max', label: 'Max' },
                  ].map((f) => (
                    <label key={f.field} className="block text-[10px] text-slate-500">
                      {f.label}
                      <input
                        type="number"
                        step="any"
                        value={d[f.field]}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [s.key]: { ...prev[s.key], [f.field]: e.target.value },
                          }))
                        }
                        className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </label>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Local Controller / Backend Connection hidden */}
    </div>
  );
}
