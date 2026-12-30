import React from 'react';

export function ToggleSwitch({ checked, onChange, disabled = false, label, size = 'md' }) {
  const sizes = {
    sm: { track: 'h-5 w-9', thumb: 'h-3.5 w-3.5', translate: 'translate-x-4' },
    md: { track: 'h-6 w-11', thumb: 'h-4 w-4', translate: 'translate-x-5' },
  };
  const s = sizes[size] || sizes.md;

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => !disabled && onChange(!checked)}
      className={`inline-flex items-center gap-2.5 ${
        disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'
      }`}
    >
      <span
        className={`relative inline-flex shrink-0 items-center rounded-full border transition-colors duration-200 ${s.track} ${
          checked
            ? 'border-emerald-500/60 bg-emerald-500'
            : 'border-slate-300 bg-slate-200 dark:border-slate-700 dark:bg-slate-800'
        }`}
      >
        <span
          className={`inline-block transform rounded-full bg-white shadow transition-transform duration-200 ${s.thumb} ${
            checked ? s.translate : 'translate-x-1'
          }`}
        />
      </span>
      {label && (
        <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
          {label}
        </span>
      )}
    </button>
  );
}
