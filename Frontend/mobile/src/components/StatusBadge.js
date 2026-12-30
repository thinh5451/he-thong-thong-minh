import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

export function StatusBadge({ label, color = '#10b981', bgColor }) {
  return (
    <View
      style={[
        styles.badge,
        {
          borderColor: `${color}55`,
          backgroundColor: bgColor || `${color}20`,
        },
      ]}
    >
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={[styles.text, { color }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  text: {
    fontSize: 11,
    fontWeight: '600',
  },
});
