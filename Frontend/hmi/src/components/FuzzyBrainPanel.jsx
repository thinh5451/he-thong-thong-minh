import React, { useMemo, useState } from 'react';
import { BrainCircuit, RotateCcw, Sparkles } from 'lucide-react';
import { useHmi } from '@/context/HmiContext';
import { computeFuzzyControl } from '@/utils/fuzzyEngine';

export function FuzzyBrainPanel() {
  const { telemetry, fuzzyResult } = useHmi();
  const [testMode, setTestMode] = useState(false);
  const [simInput, setSimInput] = useState({
    temperature: 30,
    soilMoisture: 42,
    lightLux: 5000,
    airHumidity: 75,
  });

  const activeFuzzy = useMemo(
    () => (testMode ? computeFuzzyControl(simInput) : fuzzyResult),
    [testMode, simInput, fuzzyResult]
  );

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          <BrainCircuit className="h-5 w-5 text-violet-600 dark:text-violet-400" />
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Bộ não Mamdani Fuzzy (Điều khiển Tự động AUTO)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Kiểm tra luật mờ đang kích hoạt và đầu ra PWM dự kiến cho 4 thiết bị
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setTestMode((v) => !v)}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
            testMode
              ? 'border-violet-500 bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-200'
              : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          {testMode ? 'Đang thử giả lập What-If' : 'Thử giả lập What-If'}
        </button>
      </div>

      {testMode && (
        <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-violet-200 bg-violet-50/50 p-4 sm:grid-cols-2 lg:grid-cols-4 dark:border-violet-500/30 dark:bg-violet-950/20">
          {[
            { key: 'temperature', label: 'Nhiệt độ', min: 12, max: 42, step: 0.5, unit: '°C' },
            { key: 'soilMoisture', label: 'Ẩm đất', min: 10, max: 95, step: 1, unit: '%' },
            { key: 'lightLux', label: 'Ánh sáng', min: 500, max: 32000, step: 500, unit: 'lux' },
            { key: 'airHumidity', label: 'Ẩm KK', min: 25, max: 95, step: 1, unit: '%' },
          ].map((cfg) => (
            <div key={cfg.key}>
              <div className="mb-1 flex justify-between text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  {cfg.label}
                </span>
                <span className="font-mono font-bold text-slate-900 dark:text-white">
                  {simInput[cfg.key]} {cfg.unit}
                </span>
              </div>
              <input
                type="range"
                min={cfg.min}
                max={cfg.max}
                step={cfg.step}
                value={simInput[cfg.key]}
                onChange={(e) =>
                  setSimInput((s) => ({ ...s, [cfg.key]: Number(e.target.value) }))
                }
                className="w-full accent-violet-500"
              />
            </div>
          ))}
          <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
            <button
              type="button"
              onClick={() =>
                setSimInput({
                  temperature: telemetry.temperature,
                  soilMoisture: telemetry.soilMoisture,
                  lightLux: telemetry.lightLux,
                  airHumidity: telemetry.airHumidity,
                })
              }
              className="inline-flex items-center gap-1 text-xs font-semibold text-violet-700 dark:text-violet-300 hover:underline"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Lấy giá trị cảm biến hiện tại
            </button>
          </div>
        </div>
      )}

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Luật suy luận kích hoạt
          </p>
          {activeFuzzy.triggeredRules.map((rule) => (
            <div
              key={rule.id}
              className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/60"
            >
              <div className="flex justify-between font-mono text-[11px] font-bold text-violet-600 dark:text-violet-300">
                <span>{rule.id}</span>
                <span>Strength: {rule.strength}</span>
              </div>
              <p className="mt-1 text-slate-700 dark:text-slate-200">{rule.condition}</p>
              <p className="mt-0.5 font-semibold text-emerald-600 dark:text-emerald-400">
                → {rule.action}
              </p>
            </div>
          ))}
        </div>

        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Đầu ra giải mờ PWM đề xuất
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            {[
              { key: 'pump', name: 'Bơm tưới nước' },
              { key: 'spray', name: 'Bơm phun thuốc' },
              { key: 'fan', name: 'Quạt thông gió' },
            ].map((item) => {
              const out = activeFuzzy.outputs[item.key];
              return (
                <div
                  key={item.key}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {item.name}
                  </p>
                  <p className="mt-1 font-mono text-lg font-bold text-emerald-600 dark:text-emerald-400">
                    {out.powerPercent}%
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {out.shouldRun ? 'Chạy AUTO' : 'Chờ'}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
