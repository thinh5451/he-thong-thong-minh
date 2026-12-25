import React, { useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { MOBILE_ENV } from '../config/env';
import { useMobileGarden } from '../context/MobileGardenContext';
import { StatusBadge } from '../components/StatusBadge';

export function ControlScreen() {
  const {
    colors,
    devices,
    remoteControlUnlocked,
    setRemoteControlUnlocked,
    toggleDevicePower,
    toggleDeviceMode,
    emergencyStopAll,
    resetSafetyLock,
  } = useMobileGarden();

  const [pinInput, setPinInput] = useState('');
  const [cooldownMap, setCooldownMap] = useState({});
  const hasSafetyLock = devices.some((d) => d.safetyLock);

  const handleToggleWithDelay = (deviceId) => {
    if (cooldownMap[deviceId]) return;
    toggleDevicePower(deviceId);
    setCooldownMap((prev) => ({ ...prev, [deviceId]: true }));
    setTimeout(() => {
      setCooldownMap((prev) => ({ ...prev, [deviceId]: false }));
    }, 3000);
  };

  const handleUnlock = () => {
    if (pinInput.trim() === MOBILE_ENV.SAFETY_PIN) {
      setRemoteControlUnlocked(true);
      setPinInput('');
    } else {
      Alert.alert('Sai mã PIN an toàn', 'Mã PIN mặc định để mở khóa điều khiển từ xa là 1234.');
    }
  };

  const confirmEmergencyStop = () => {
    Alert.alert(
      'Xác nhận Dừng Khẩn Cấp (E-STOP)',
      'Toàn bộ bơm, quạt, đèn và van phun sương sẽ bị ngắt và khóa an toàn. Tiếp tục?',
      [
        { text: 'Hủy', style: 'cancel' },
        { text: 'DỪNG KHẨN CẤP', style: 'destructive', onPress: emergencyStopAll },
      ]
    );
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {/* Safety Permission Gate (INF1203 Phụ lục 02) */}
      <View
        style={[
          styles.safetyBox,
          {
            backgroundColor: colors.card,
            borderColor: remoteControlUnlocked ? '#10b98166' : '#f59e0b66',
          },
        ]}
      >
        <View style={styles.rowBetween}>
          <View style={styles.rowGap}>
            <Ionicons
              name={remoteControlUnlocked ? 'shield-checkmark' : 'lock-closed'}
              size={20}
              color={remoteControlUnlocked ? '#10b981' : '#f59e0b'}
            />
            <Text style={[styles.cardTitle, { color: colors.text }]}>
              Phân quyền điều khiển an toàn
            </Text>
          </View>
          <StatusBadge
            label={remoteControlUnlocked ? 'Đã mở khóa' : 'Đang khóa'}
            color={remoteControlUnlocked ? '#10b981' : '#f59e0b'}
          />
        </View>

        {!remoteControlUnlocked ? (
          <View style={styles.unlockArea}>
            <Text style={[styles.hintText, { color: colors.textMuted }]}>
              Theo quy định an toàn IoT, chỉ cho phép điều khiển từ xa khi đã xác thực PIN (mặc định: 1234).
            </Text>
            <View style={styles.pinRow}>
              <TextInput
                value={pinInput}
                onChangeText={setPinInput}
                placeholder="Nhập PIN (1234)"
                placeholderTextColor={colors.textMuted}
                keyboardType="number-pad"
                secureTextEntry
                style={[
                  styles.pinInput,
                  {
                    backgroundColor: colors.cardAlt,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
              />
              <TouchableOpacity
                onPress={handleUnlock}
                style={[styles.unlockBtn, { backgroundColor: colors.accent }]}
              >
                <Text style={styles.unlockBtnText}>Mở khóa</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View style={styles.rowBetween}>
            <Text style={[styles.hintText, { color: colors.textMuted, flex: 1 }]}>
              Đã cấp quyền điều khiển thiết bị vườn Cải bẹ xanh.
            </Text>
            <TouchableOpacity
              onPress={() => setRemoteControlUnlocked(false)}
              style={[styles.lockBtn, { borderColor: colors.border }]}
            >
              <Text style={{ fontSize: 11, fontWeight: '700', color: colors.text }}>
                Khóa lại
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* Emergency Stop Banner */}
      {hasSafetyLock ? (
        <TouchableOpacity
          disabled={!remoteControlUnlocked}
          onPress={resetSafetyLock}
          style={[
            styles.estopBtn,
            { backgroundColor: '#10b981', opacity: remoteControlUnlocked ? 1 : 0.5 },
          ]}
        >
          <Ionicons name="checkmark-circle" size={18} color="#ffffff" />
          <Text style={styles.estopText}>MỞ KHÓA E-STOP HỆ THỐNG</Text>
        </TouchableOpacity>
      ) : (
        <TouchableOpacity
          onPress={confirmEmergencyStop}
          style={[styles.estopBtn, { backgroundColor: '#e11d48' }]}
        >
          <Ionicons name="warning" size={18} color="#ffffff" />
          <Text style={styles.estopText}>DỪNG KHẨN CẤP (E-STOP)</Text>
        </TouchableOpacity>
      )}

      {/* Devices List */}
      {devices.map((dev) => (
        <View
          key={dev.id}
          style={[
            styles.deviceCard,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.devName, { color: colors.text }]}>{dev.name}</Text>
              <Text style={[styles.hintText, { color: colors.textMuted }]}>
                {dev.description}
              </Text>
            </View>

            <Switch
              value={dev.isOn}
              disabled={!remoteControlUnlocked || dev.safetyLock || Boolean(cooldownMap[dev.id])}
              onValueChange={() => handleToggleWithDelay(dev.id)}
              trackColor={{ false: '#475569', true: '#10b981' }}
            />
          </View>

          <View style={[styles.devFooter, { borderTopColor: colors.border }]}>
            <Text style={{ fontSize: 12, color: colors.textMuted }}>
              Trạng thái:{' '}
              <Text
                style={{
                  fontWeight: '700',
                  color: dev.safetyLock
                    ? '#f43f5e'
                    : dev.isOn
                    ? colors.accent
                    : colors.textMuted,
                }}
              >
                {dev.safetyLock
                  ? 'KHÓA E-STOP'
                  : dev.isOn
                  ? `ĐANG CHẠY (${dev.powerPercent}%)`
                  : 'ĐANG DỪNG'}
              </Text>
            </Text>

            <TouchableOpacity
              disabled={!remoteControlUnlocked}
              onPress={() => toggleDeviceMode(dev.id)}
              style={[
                styles.modePill,
                {
                  backgroundColor:
                    dev.mode === 'auto' ? `${colors.aiAccent}25` : `${colors.warning}25`,
                  opacity: remoteControlUnlocked ? 1 : 0.5,
                },
              ]}
            >
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: '700',
                  color: dev.mode === 'auto' ? colors.aiAccent : colors.warning,
                }}
              >
                {dev.mode.toUpperCase()}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 14, paddingBottom: 28, gap: 12 },
  safetyBox: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 14, fontWeight: '700' },
  hintText: { fontSize: 12, lineHeight: 17 },
  unlockArea: { gap: 8 },
  pinRow: { flexDirection: 'row', gap: 8 },
  pinInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
  },
  unlockBtn: {
    borderRadius: 10,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  unlockBtnText: { color: '#ffffff', fontSize: 12, fontWeight: '700' },
  lockBtn: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  estopBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 14,
    paddingVertical: 12,
  },
  estopText: { color: '#ffffff', fontSize: 13, fontWeight: '800' },
  deviceCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  devName: { fontSize: 14, fontWeight: '700' },
  devFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    paddingTop: 10,
  },
  modePill: {
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
});
