import { PEST_CATALOG } from '../config/gardenDefaults';

export async function detectPestMobile({ scenarioId = null, mode = 'mock', apiUrl }) {
  if (mode === 'api' && apiUrl) {
    const res = await fetch(apiUrl, { method: 'POST' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  }

  await new Promise((r) => setTimeout(r, 400));

  const selected =
    PEST_CATALOG.find((p) => p.id === scenarioId) ||
    PEST_CATALOG[Math.floor(Math.random() * PEST_CATALOG.length)];

  const confidence =
    selected.id === 'healthy'
      ? Number((94 + Math.random() * 4.5).toFixed(1))
      : Number((85 + Math.random() * 12).toFixed(1));

  return {
    id: `mscan-${Date.now()}`,
    timestamp: new Date().toISOString(),
    pest: selected,
    confidence,
    inferenceMs: 41,
  };
}
