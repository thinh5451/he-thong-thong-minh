import React from 'react';
import { BellRing, Trash2 } from 'lucide-react';
import { useHmi } from '@/context/HmiContext';

export function AlarmLogPanel() {
  const { alarms, clearAlarms } = useHmi();

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
      <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <BellRing className="h-4 w-4 text-rose-500" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Nhật ký Thao tác &amp; Cảnh báo HMI
          </h2>
        </div>

        <button
          type="button"
          onClick={clearAlarms}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Xóa log
        </button>
      </div>

      <div className="mt-3 max-h-64 space-y-2 overflow-y-auto pr-1">
        {alarms.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">
            Chưa có sự kiện vận hành nào.
          </p>
        ) : (
          alarms.map((item) => (
            <div
              key={item.id}
              className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs ${
                item.level === 'critical'
                  ? 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/30 dark:text-rose-200'
                  : item.level === 'warning'
                  ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/20 dark:text-amber-200'
                  : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300'
              }`}
            >
              <div>
                <span className="mr-2 font-bold">[{item.source}]</span>
                <span>{item.message}</span>
              </div>
              <span className="font-mono text-[11px] opacity-75">
                {new Date(item.timestamp).toLocaleTimeString('vi-VN')}
              </span>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
