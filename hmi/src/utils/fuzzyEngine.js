function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function triMF(x, a, b, c) {
  if (x <= a || x >= c) return 0;
  if (x === b) return 1;
  return x < b ? (x - a) / (b - a) : (c - x) / (c - b);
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

export function computeFuzzyControl({ temperature, soilMoisture, lightLux, airHumidity = 70 }) {
  const temp = clamp(Number(temperature) || 24.8, 0, 50);
  const soil = clamp(Number(soilMoisture) || 66, 0, 100);
  const light = clamp(Number(lightLux) || 13800, 0, 40000);
  const hum = clamp(Number(airHumidity) || 70, 0, 100);

  const soilMF = {
    dry: Number(trapLeftMF(soil, 40, 60).toFixed(2)),
    optimal: Number(triMF(soil, 52, 68, 82).toFixed(2)),
    wet: Number(trapRightMF(soil, 74, 88).toFixed(2)),
  };
  const tempMF = {
    cool: Number(trapLeftMF(temp, 16, 22).toFixed(2)),
    ideal: Number(triMF(temp, 18, 24, 29).toFixed(2)),
    hot: Number(trapRightMF(temp, 27, 33).toFixed(2)),
  };
  const lightMF = {
    dark: Number(trapLeftMF(light, 4000, 9000).toFixed(2)),
    moderate: Number(triMF(light, 6000, 14000, 22000).toFixed(2)),
    bright: Number(trapRightMF(light, 18000, 26000).toFixed(2)),
  };
  const humMF = {
    low: Number(trapLeftMF(hum, 45, 60).toFixed(2)),
    normal: Number(triMF(hum, 52, 68, 82).toFixed(2)),
    high: Number(trapRightMF(hum, 78, 90).toFixed(2)),
  };

  const triggeredRules = [];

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

  const fanHigh = Math.max(tempMF.hot, humMF.high);
  const fanMedium = Math.max(tempMF.ideal * 0.55, humMF.normal * 0.4);
  const fanLow = Math.min(tempMF.cool, humMF.low);

  if (tempMF.hot > 0.2 || humMF.high > 0.2) {
    triggeredRules.push({
      id: 'R2',
      condition: `Nhiệt NÓNG (${tempMF.hot}) hoặc Ẩm KK CAO (${humMF.high})`,
      action: 'Tăng quạt thông gió hạ nhiệt/ẩm',
      strength: Number(Math.max(tempMF.hot, humMF.high).toFixed(2)),
    });
  }

  if (lightMF.dark > 0.2) {
    triggeredRules.push({
      id: 'R3',
      condition: `Ánh sáng YẾU (${lightMF.dark})`,
      action: 'Bật đèn LED quang hợp bù sáng',
      strength: lightMF.dark,
    });
  }

  const misterStrength = Math.min(tempMF.hot, 1 - humMF.high);
  if (misterStrength > 0.25) {
    triggeredRules.push({
      id: 'R4',
      condition: `Nóng (${tempMF.hot}) & Chưa bão hòa ẩm`,
      action: 'Kích hoạt van phun sương làm mát',
      strength: Number(misterStrength.toFixed(2)),
    });
  }

  if (triggeredRules.length === 0) {
    triggeredRules.push({
      id: 'R0',
      condition: 'Môi trường Cải bẹ xanh đạt vùng tối ưu',
      action: 'Duy trì trạng thái chờ tiết kiệm điện',
      strength: 1,
    });
  }

  const defuzzify = (low, med, high) => {
    const sum = low + med + high;
    if (sum === 0) return 0;
    return Math.round(clamp((low * 0 + med * 45 + high * 92) / sum, 0, 100));
  };

  const pumpPower = defuzzify(pumpLow + 0.15, pumpMedium, pumpHigh);
  const fanPower = defuzzify(fanLow + 0.15, fanMedium, fanHigh);
  const lightPower = defuzzify(lightMF.bright + 0.15, lightMF.moderate * 0.35, lightMF.dark);
  const misterPower = misterStrength > 0.3 ? Math.round(misterStrength * 85) : 0;

  return {
    inputs: { temperature: temp, soilMoisture: soil, lightLux: light, airHumidity: hum },
    memberships: { soilMF, tempMF, lightMF, humMF },
    outputs: {
      pump: { powerPercent: pumpPower, shouldRun: pumpPower >= 25 },
      fan: { powerPercent: fanPower, shouldRun: fanPower >= 25 },
      light: { powerPercent: lightPower, shouldRun: lightPower >= 25 },
      spray: { powerPercent: 0, shouldRun: false },
    },
    triggeredRules: triggeredRules.sort((a, b) => b.strength - a.strength),
  };
}
