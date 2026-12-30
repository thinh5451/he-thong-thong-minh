import React from 'react';
import { getPestInfoById } from '@/constants/pestCatalog';

export function BoundingBoxOverlay({ detections = [], visible = true }) {
  if (!visible || !detections || detections.length === 0) return null;

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {detections.map((det) => {
        const pest = getPestInfoById(det.pestId);
        const color = pest.color || '#10b981';

        return (
          <div
            key={det.id}
            style={{
              left: `${det.bbox.x}%`,
              top: `${det.bbox.y}%`,
              width: `${det.bbox.width}%`,
              height: `${det.bbox.height}%`,
              borderColor: color,
            }}
            className="absolute rounded-lg border-2 shadow-[0_0_16px_rgba(0,0,0,0.45)] transition-all duration-300"
          >
            {/* Corner ticks */}
            <div
              style={{ backgroundColor: color }}
              className="inline-flex -translate-y-full items-center gap-1.5 rounded-t-md px-2 py-0.5 text-[11px] font-semibold text-slate-950 shadow"
            >
              <span>{det.label}</span>
              <span className="font-mono">{det.confidence}%</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
