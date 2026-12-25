import React, { useState } from 'react';
import { Droplets, Fan, Lock, Play, SprayCan, Square, Sun } from 'lucide-react';
import { useHmi } from '@/context/HmiContext';

const ICONS = {
  pump: Droplets,
  spray: SprayCan,
  fan: Fan,
  light: Sun,
};

export function ActuatorPanel() {
  const { devices, startDevice, stopDevice, setDeviceMode, setDevicePower } = useHmi();
  const [cooldownMap, setCooldownMap] = useState({});

  const triggerWithDelay = (deviceId, action) => {
    if (cooldownMap[deviceId]) return;
    action(deviceId);
    setCooldownMap((prev) => ({ ...prev, [deviceId]: true }));
    setTimeout(() => {
      setCooldownMap((prev) => ({ ...prev, [deviceId]: false }));
    }, 3000);
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      {devices.map((dev) => {
        const Icon = ICONS[dev.type] || Droplets;
        const isAuto = dev.mode === 'auto';

        return (
          <div
            key={dev.id}
            className={`rounded-2xl border p-5 transition-all ${
              dev.safetyLock
                ? 'border-rose-400 bg-rose-50 dark:border-rose-500/50 dark:bg-rose-950/25'
                : dev.isOn
                ? 'border-emerald-400 bg-white shadow-md dark:border-emerald-500/50 dark:bg-slate-900'
                : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/70'
            }`}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-12 w-12 items-center justify-center rounded-xl border ${
                    dev.isOn
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-600 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-400'
                      : 'border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400'
                  }`}
                >
                  <Icon
                    className={`h-6 w-6 ${
                      dev.isOn && dev.type === 'fan' ? 'animate-spin' : ''
                    }`}
                  />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {dev.name}
                    </h3>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {dev.channel}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {dev.description}
                  </p>
                </div>
              </div>

              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  dev.safetyLock
                    ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300'
                    : dev.isOn
                    ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                {dev.safetyLock ? 'LOCKED' : dev.isOn ? 'RUN' : 'STOP'}
              </span>
            </div>

            {/* Auto / Manual Selector */}
            <div className="mt-4 flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/60">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Chế độ vận hành
              </span>
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs dark:border-slate-800 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => setDeviceMode(dev.id, 'auto')}
                  className={`rounded-md px-3 py-1 font-bold transition-colors ${
                    isAuto
                      ? 'bg-violet-600 text-white'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
                  }`}
                >
                  AUTO
                </button>
                <button
                  type="button"
                  onClick={() => setDeviceMode(dev.id, 'manual')}
                  className={`rounded-md px-3 py-1 font-bold transition-colors ${
                    !isAuto
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
                  }`}
                >
                  MANUAL
                </button>
              </div>
            </div>

            {/* Industrial Touch START / STOP Pushbuttons */}
            <div className="mt-3 grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={dev.safetyLock || Boolean(cooldownMap[dev.id])}
                onClick={() => triggerWithDelay(dev.id, startDevice)}
                className={`inline-flex items-center justify-center gap-2 rounded-xl py-3 text-xs font-bold transition-all disabled:cursor-not-allowed disabled:opacity-40 ${
                  dev.isOn
                    ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/25'
                    : 'border border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/20'
                }`}
              >
                <Play className="h-4 w-4 fill-current" />
                START
              </button>

              <button
                type="button"
                disabled={dev.safetyLock || Boolean(cooldownMap[dev.id])}
                onClick={() => triggerWithDelay(dev.id, stopDevice)}
                className={`inline-flex items-center justify-center gap-2 rounded-xl py-3 text-xs font-bold transition-all disabled:cursor-not-allowed disabled:opacity-40 ${
                  !dev.isOn
                    ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/20'
                    : 'border border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20'
                }`}
              >
                <Square className="h-4 w-4 fill-current" />
                STOP
              </button>
            </div>

            {/* PWM Slider */}
            <div className="mt-4">
              <div className="mb-1 flex justify-between text-xs">
                <span className="text-slate-500 dark:text-slate-400">
                  Công suất đầu ra (PWM)
                </span>
                <span className="font-mono font-bold text-slate-900 dark:text-white">
                  {dev.powerPercent}%
                </span>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                step="5"
                disabled={dev.safetyLock}
                value={dev.powerPercent}
                onChange={(e) => setDevicePower(dev.id, e.target.value)}
                className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-200 accent-emerald-500 dark:bg-slate-800 disabled:cursor-not-allowed"
              />
            </div>

            <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11px] text-slate-500 dark:border-slate-800">
              <span>{dev.id}</span>
              <span className="inline-flex items-center gap-1">
                {dev.safetyLock && <Lock className="h-3 w-3 text-rose-500" />}
                {dev.lastActionBy}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
