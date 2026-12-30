export const SENSOR_METADATA = [
  {
    key: 'temperature',
    label: 'Nhiệt độ không khí',
    shortLabel: 'Nhiệt độ',
    unit: '°C',
    minScale: 0,
    maxScale: 50,
    color: '#fb923c',
    bgClass:
      'bg-orange-50 text-orange-600 border-orange-200 dark:bg-orange-500/10 dark:text-orange-400 dark:border-orange-500/20',
    icon: 'Thermometer',
  },
  {
    key: 'airHumidity',
    label: 'Độ ẩm không khí',
    shortLabel: 'Ẩm KK',
    unit: '%',
    minScale: 0,
    maxScale: 100,
    color: '#38bdf8',
    bgClass:
      'bg-sky-50 text-sky-600 border-sky-200 dark:bg-sky-500/10 dark:text-sky-400 dark:border-sky-500/20',
    icon: 'Droplets',
  },
  {
    key: 'soilMoisture',
    label: 'Độ ẩm đất',
    shortLabel: 'Ẩm đất',
    unit: '%',
    minScale: 0,
    maxScale: 100,
    color: '#34d399',
    bgClass:
      'bg-emerald-50 text-emerald-600 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20',
    icon: 'Sprout',
  },
  {
    key: 'lightLux',
    label: 'Cường độ ánh sáng',
    shortLabel: 'Ánh sáng',
    unit: 'lux',
    minScale: 0,
    maxScale: 40000,
    color: '#eab308',
    bgClass:
      'bg-amber-50 text-amber-600 border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20',
    icon: 'Sun',
  },
];
