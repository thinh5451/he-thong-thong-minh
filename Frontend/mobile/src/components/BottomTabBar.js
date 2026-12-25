import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useMobileGarden } from '../context/MobileGardenContext';

const TABS = [
  { id: 'monitor', label: 'Giám sát', icon: 'pulse-outline' },
  { id: 'camera', label: 'Camera AI', icon: 'videocam-outline' },
  { id: 'control', label: 'Điều khiển', icon: 'options-outline' },
  { id: 'alerts', label: 'Cài đặt', icon: 'settings-outline' },
];

export function BottomTabBar({ activeTab, onChangeTab }) {
  const { colors, unreadAlertsCount } = useMobileGarden();

  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: colors.tabBar,
          borderTopColor: colors.border,
        },
      ]}
    >
      {TABS.map((tab) => {
        const active = activeTab === tab.id;
        const tint = active ? colors.accent : colors.textMuted;

        return (
          <TouchableOpacity
            key={tab.id}
            style={styles.tabItem}
            onPress={() => onChangeTab(tab.id)}
          >
            <View>
              <Ionicons name={tab.icon} size={21} color={tint} />
              {tab.id === 'monitor' && unreadAlertsCount > 0 && (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{unreadAlertsCount}</Text>
                </View>
              )}
            </View>
            <Text style={[styles.label, { color: tint, fontWeight: active ? '700' : '500' }]}>
              {tab.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingTop: 8,
    paddingBottom: 10,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  label: {
    fontSize: 11,
  },
  badge: {
    position: 'absolute',
    right: -8,
    top: -4,
    backgroundColor: '#f43f5e',
    borderRadius: 99,
    minWidth: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: {
    color: '#ffffff',
    fontSize: 9,
    fontWeight: '700',
  },
});
