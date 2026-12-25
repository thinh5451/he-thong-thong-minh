import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useMobileGarden } from '../context/MobileGardenContext';
import { formatSensorValue, getSensorStatus } from '../utils/formatters';
import { StatusBadge } from './StatusBadge';

export function SensorCard({ sensor, value }) {
  const { colors } = useMobileGarden();
  const status = getSensorStatus(value, sensor.threshold);

  const badgeInfo =
    status === 'normal'
      ? { label: 'Tối ưu', color: '#10b981' }
      : status === 'warning'
      ? { label: 'Cận ngưỡng', color: '#f59e0b' }
      : { label: 'Vượt ngưỡng', color: '#f43f5e' };

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.card, borderColor: colors.border },
      ]}
    >
      <View style={styles.topRow}>
        <View
          style={[
            styles.iconWrap,
            { backgroundColor: `${sensor.color}20`, borderColor: `${sensor.color}40` },
          ]}
        >
          <Ionicons name={sensor.icon} size={18} color={sensor.color} />
        </View>
        <StatusBadge label={badgeInfo.label} color={badgeInfo.color} />
      </View>

      <Text style={[styles.label, { color: colors.textMuted }]}>{sensor.label}</Text>
      <View style={styles.valRow}>
        <Text style={[styles.value, { color: colors.text }]}>
          {formatSensorValue(value, sensor.key)}
        </Text>
        <Text style={[styles.unit, { color: colors.textMuted }]}>{sensor.unit}</Text>
      </View>

      <Text style={[styles.optimal, { color: colors.textMuted }]}>
        Chuẩn: {sensor.threshold.optimalMin}–{sensor.threshold.optimalMax} {sensor.unit}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '48.5%',
    borderRadius: 16,
    borderWidth: 1,
    padding: 13,
    marginBottom: 10,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  iconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 12,
    fontWeight: '500',
  },
  valRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
    marginTop: 4,
  },
  value: {
    fontSize: 22,
    fontWeight: '700',
  },
  unit: {
    fontSize: 12,
    fontWeight: '500',
  },
  optimal: {
    fontSize: 10,
    marginTop: 8,
  },
});
