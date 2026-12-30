/**
 * Mamdani Fuzzy Inference Engine cho hệ thống vườn thông minh (INF1203)
 * Đầu vào: Nhiệt độ (°C), Độ ẩm đất (%), Cường độ ánh sáng (lux)
 * Đầu ra: Công suất Bơm tưới (%), Công suất Quạt thông gió (%), Công suất Đèn quang hợp (%)
 */

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function triMF(x, a, b, c) {
  if (x <= a || x >= c) return 0;
  if (x === b) return 1;
  if (x < b) return (x - a) / (b - a);
  return (c - x) / (c - b);
}

function trapLeftMF(x, a, b) {
  if (x <= a) return 1;
  if (x >= b) return 0;
  return (b - x) / (b - a);
}

function trapRightMF(x, a, b) {
  if (x <= a) return 0;
  if (x >= b) return 1;
  return (x - a) / (b - a);
}

export function computeFuzzyControl({ temperature, soilMoisture, lightLux, airHumidity = 68 }) {
  const temp = clamp(Number(temperature) || 25, 0, 50);
  const soil = clamp(Number(soilMoisture) || 55, 0, 100);
  const light = clamp(Number(lightLux) || 12000, 0, 40000);
  const hum = clamp(Number(airHumidity) || 68, 0, 100);

  // 1. Fuzzification (Mờ hóa đầu vào)
  const soilMF = {
    dry: Number(trapLeftMF(soil, 35, 55).toFixed(2)),
    optimal: Number(triMF(soil, 45, 62, 78).toFixed(2)),
    wet: Number(trapRightMF(soil, 70, 85).toFixed(2)),
  };

  const tempMF = {
    cool: Number(trapLeftMF(temp, 18, 24).toFixed(2)),
    ideal: Number(triMF(temp, 21, 26, 31).toFixed(2)),
    hot: Number(trapRightMF(temp, 28, 34).toFixed(2)),
  };

  const lightMF = {
    dark: Number(trapLeftMF(light, 4000, 9000).toFixed(2)),
    moderate: Number(triMF(light, 6000, 14000, 22000).toFixed(2)),
    bright: Number(trapRightMF(light, 18000, 26000).toFixed(2)),
  };

  const humMF = {
    low: Number(trapLeftMF(hum, 45, 60).toFixed(2)),
    normal: Number(triMF(hum, 52, 68, 82).toFixed(2)),
    high: Number(trapRightMF(hum, 76, 88).toFixed(2)),
  };

  // 2. Rule Evaluation (Tập luật suy luận mờ)
  const triggeredRules = [];

  // Pump rules
  const pumpHigh = Math.max(soilMF.dry, Math.min(soilMF.optimal, tempMF.hot) * 0.7);
  const pumpMedium = Math.min(soilMF.optimal, tempMF.ideal) * 0.45;
  const pumpLow = soilMF.wet;

  if (soilMF.dry > 0.2) {
    triggeredRules.push({
      id: 'R1',
      condition: `Độ ẩm đất KHÔ (${soilMF.dry})`,
      action: 'Mở bơm tưới công suất cao',
      strength: soilMF.dry,
    });
  }
  if (tempMF.hot > 0.2 && soilMF.optimal > 0.2) {
    triggeredRules.push({
      id: 'R2',
      condition: `Nhiệt độ NÓNG (${tempMF.hot}) & Đất VỪA (${soilMF.optimal})`,
      action: 'Bù ẩm nhẹ chống bốc hơi',
      strength: Number(Math.min(tempMF.hot, soilMF.optimal).toFixed(2)),
    });
  }

  // Fan rules
  const fanHigh = Math.max(tempMF.hot, humMF.high);
  const fanMedium = Math.max(tempMF.ideal * 0.55, humMF.normal * 0.4);
  const fanLow = Math.min(tempMF.cool, humMF.low);

  if (tempMF.hot > 0.2 || humMF.high > 0.2) {
    triggeredRules.push({
      id: 'R3',
      condition: `Nhiệt độ NÓNG (${tempMF.hot}) hoặc Ẩm KK CAO (${humMF.high})`,
      action: 'Tăng tốc quạt đối lưu hạ nhiệt/ẩm',
      strength: Number(Math.max(tempMF.hot, humMF.high).toFixed(2)),
    });
  }

  // Grow Light rules
  const lightHigh = lightMF.dark;
  const lightMedium = lightMF.moderate * 0.35;
  const lightLow = lightMF.bright;

  if (lightMF.dark > 0.2) {
    triggeredRules.push({
      id: 'R4',
      condition: `Ánh sáng YẾU (${lightMF.dark})`,
      action: 'Bật đèn LED quang hợp bù sáng',
      strength: lightMF.dark,
    });
  }

  // Mister rules (làm mát khi nóng và độ ẩm không khí không quá cao)
  const misterStrength = Math.min(tempMF.hot, 1 - humMF.high);
  if (misterStrength > 0.25) {
    triggeredRules.push({
      id: 'R5',
      condition: `Nóng (${tempMF.hot}) & Chưa bão hòa ẩm`,
      action: 'Kích hoạt phun sương làm mát',
      strength: Number(misterStrength.toFixed(2)),
    });
  }

  if (triggeredRules.length === 0) {
    triggeredRules.push({
      id: 'R0',
      condition: 'Mọi thông số nằm trong vùng tối ưu',
      action: 'Duy trì trạng thái cân bằng tiết kiệm năng lượng',
      strength: 1,
    });
  }

  // 3. Defuzzification (Giải mờ trọng tâm đơn giản hóa - Weighted Average)
  const defuzzify = (low, med, high) => {
    const sumWeights = low + med + high;
    if (sumWeights === 0) return 0;
    const raw = (low * 0 + med * 45 + high * 92) / sumWeights;
    return Math.round(clamp(raw, 0, 100));
  };

  const pumpPower = defuzzify(pumpLow + 0.15, pumpMedium, pumpHigh);
  const fanPower = defuzzify(fanLow + 0.15, fanMedium, fanHigh);
  const lightPower = defuzzify(lightLow + 0.15, lightMedium, lightHigh);
  const misterPower = misterStrength > 0.3 ? Math.round(misterStrength * 85) : 0;

  return {
    inputs: { temperature: temp, soilMoisture: soil, lightLux: light, airHumidity: hum },
    memberships: { soilMF, tempMF, lightMF, humMF },
    outputs: {
      pump: { powerPercent: pumpPower, shouldRun: pumpPower >= 25 },
      fan: { powerPercent: fanPower, shouldRun: fanPower >= 25 },
      light: { powerPercent: lightPower, shouldRun: lightPower >= 25 },
      mister: { powerPercent: misterPower, shouldRun: misterPower >= 25 },
    },
    triggeredRules: triggeredRules.sort((a, b) => b.strength - a.strength),
    evaluatedAt: new Date().toISOString(),
  };
}
