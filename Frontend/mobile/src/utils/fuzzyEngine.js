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

  const soilDry = trapLeftMF(soil, 40, 60);
  const soilOpt = triMF(soil, 52, 68, 82);
  const soilWet = trapRightMF(soil, 74, 88);

  const tempCool = trapLeftMF(temp, 16, 22);
  const tempIdeal = triMF(temp, 18, 24, 29);
  const tempHot = trapRightMF(temp, 27, 33);

  const lightDark = trapLeftMF(light, 4000, 9000);
  const lightMod = triMF(light, 6000, 14000, 22000);
  const lightBright = trapRightMF(light, 18000, 26000);

  const humHigh = trapRightMF(hum, 78, 90);

  const defuzzify = (low, med, high) => {
    const sum = low + med + high;
    if (sum === 0) return 0;
    return Math.round(clamp((low * 0 + med * 45 + high * 92) / sum, 0, 100));
  };

  const pumpPower = defuzzify(
    soilWet + 0.15,
    Math.min(soilOpt, tempIdeal) * 0.45,
    Math.max(soilDry, Math.min(soilOpt, tempHot) * 0.7)
  );
  const fanPower = defuzzify(
    tempCool + 0.15,
    tempIdeal * 0.55,
    Math.max(tempHot, humHigh)
  );
  const lightPower = defuzzify(lightBright + 0.15, lightMod * 0.35, lightDark);
  const misterStrength = Math.min(tempHot, 1 - humHigh);
  const misterPower = misterStrength > 0.3 ? Math.round(misterStrength * 85) : 0;

  let summary = 'Thông số Cải bẹ xanh ổn định — duy trì cân bằng.';
  if (soilDry > 0.35) summary = 'Đất khô: AI tăng công suất Bơm tưới nhỏ giọt.';
  else if (tempHot > 0.35 || humHigh > 0.35)
    summary = 'Nhiệt/Ẩm cao: AI tăng Quạt thông gió bảo vệ bẹ cải.';
  else if (lightDark > 0.35) summary = 'Ánh sáng yếu: AI bật Đèn LED bù sáng.';

  return {
    summary,
    outputs: {
      pump: { powerPercent: pumpPower, shouldRun: pumpPower >= 25 },
      fan: { powerPercent: fanPower, shouldRun: fanPower >= 25 },
      light: { powerPercent: lightPower, shouldRun: lightPower >= 25 },
      mister: { powerPercent: misterPower, shouldRun: misterPower >= 25 },
    },
  };
}
