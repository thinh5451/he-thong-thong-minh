import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { GARDEN_INFO } from '../config/gardenDefaults';
import { useMobileGarden } from '../context/MobileGardenContext';

export function HeaderBar({ onOpenAlerts }) {
  const { themeMode, setThemeMode, colors, remoteControlUnlocked, alerts } =
    useMobileGarden();
  const unreadCount = alerts?.filter((a) => !a.read)?.length || 0;

  return (
    <View
      style={[
        styles.header,
        {
          backgroundColor: colors.card,
          borderBottomColor: colors.border,
        },
      ]}
    >
      <View style={styles.brandRow}>
        <View style={[styles.logoBox, { backgroundColor: colors.accent }]}>
          <Ionicons name="leaf" size={18} color="#ffffff" />
        </View>
        <View>
          <Text style={[styles.title, { color: colors.text }]}>
            Hệ thống giám sát vườn
          </Text>
          <Text style={[styles.subtitle, { color: colors.accent }]}>
            {GARDEN_INFO.name} · {GARDEN_INFO.areaM2}m²
          </Text>
        </View>
      </View>

      <View style={styles.rightRow}>
        {onOpenAlerts && (
          <TouchableOpacity
            onPress={onOpenAlerts}
            style={[
              styles.lockPill,
              {
                backgroundColor: colors.cardAlt,
                borderColor: colors.border,
                position: 'relative',
              },
            ]}
          >
            <Ionicons name="notifications-outline" size={16} color={colors.text} />
            {unreadCount > 0 && (
              <View
                style={{
                  position: 'absolute',
                  top: -3,
                  right: -3,
                  minWidth: 15,
                  height: 15,
                  borderRadius: 8,
                  backgroundColor: '#ef4444',
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingHorizontal: 3,
                }}
              >
                <Text style={{ color: '#fff', fontSize: 9, fontWeight: '700' }}>
                  {unreadCount}
                </Text>
              </View>
            )}
          </TouchableOpacity>
        )}
        {remoteControlUnlocked && (
          <View
            style={[
              styles.lockPill,
              { backgroundColor: '#10b98122', borderColor: '#10b98155' },
            ]}
          >
            <Ionicons name="lock-open-outline" size={12} color="#10b981" />
          </View>
        )}

        {/* Moon / Light Switcher */}
        <View
          style={[
            styles.themeGroup,
            { backgroundColor: colors.cardAlt, borderColor: colors.border },
          ]}
        >
          <TouchableOpacity
            onPress={() => setThemeMode('dark')}
            style={[
              styles.themeBtn,
              themeMode === 'dark' && { backgroundColor: '#334155' },
            ]}
          >
            <Ionicons
              name="moon"
              size={14}
              color={themeMode === 'dark' ? '#c4b5fd' : colors.textMuted}
            />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setThemeMode('light')}
            style={[
              styles.themeBtn,
              themeMode === 'light' && { backgroundColor: '#ffffff' },
            ]}
          >
            <Ionicons
              name="sunny"
              size={14}
              color={themeMode === 'light' ? '#d97706' : colors.textMuted}
            />
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  logoBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 11,
    fontWeight: '600',
  },
  rightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  lockPill: {
    padding: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  themeGroup: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 10,
    borderWidth: 1,
    gap: 2,
  },
  themeBtn: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 7,
  },
});
