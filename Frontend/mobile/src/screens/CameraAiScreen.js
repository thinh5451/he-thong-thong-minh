import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { WebView } from 'react-native-webview';
import { GARDEN_INFO, PEST_CATALOG } from '../config/gardenDefaults';
import { useMobileGarden } from '../context/MobileGardenContext';
import { StatusBadge } from '../components/StatusBadge';
import { formatTime } from '../utils/formatters';

export function CameraAiScreen() {
  const {
    colors,
    apiBaseUrl,
    cameraMode,
    setCameraMode,
    cameraStreamUrl,
    isScanningPest,
    latestScan,
    runPestScan,
    telemetry,
  } = useMobileGarden();

  const pest = latestScan?.pest;
  const isHealthy = pest?.id === 'healthy';
  const [streamError, setStreamError] = useState(false);
  const [snapshotUrl, setSnapshotUrl] = useState(null);

  // React Native <Image> cannot decode MJPEG streams; poll latest captured frame instead
  useEffect(() => {
    let cancelled = false;
    const baseOrigin = (apiBaseUrl || 'http://192.168.69.103:8000/api/v1').replace(/\/api\/v1\/?$/, '');
    const fetchLatestFrame = async () => {
      try {
        const res = await fetch(
          `${apiBaseUrl || 'http://192.168.69.103:8000/api/v1'}/camera/captures?device_code=esp32-node-01&limit=1`
        );
        if (!res.ok) return;
        const rows = await res.json();
        const latest = Array.isArray(rows) ? rows[0] : null;
        if (!cancelled && latest?.image_path) {
          setSnapshotUrl(`${baseOrigin}/captures/${latest.image_path}?t=${Date.now()}`);
          setStreamError(false);
        }
      } catch {
        // keep last frame
      }
    };
    fetchLatestFrame();
    const timer = setInterval(fetchLatestFrame, 2500);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [apiBaseUrl]);

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {/* Mode Switcher */}
      <View
        style={[
          styles.modeBar,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
      >
        <TouchableOpacity
          onPress={() => setCameraMode('monitoring')}
          style={[
            styles.modeBtn,
            cameraMode === 'monitoring' && { backgroundColor: colors.accent },
          ]}
        >
          <Text
            style={{
              fontSize: 12,
              fontWeight: '700',
              color: cameraMode === 'monitoring' ? '#ffffff' : colors.textMuted,
            }}
          >
            Giám sát sinh trưởng
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => setCameraMode('pest_detection')}
          style={[
            styles.modeBtn,
            cameraMode === 'pest_detection' && { backgroundColor: colors.aiAccent },
          ]}
        >
          <Text
            style={{
              fontSize: 12,
              fontWeight: '700',
              color: cameraMode === 'pest_detection' ? '#ffffff' : colors.textMuted,
            }}
          >
            Mode Nhận diện sâu bệnh
          </Text>
        </TouchableOpacity>
      </View>

      {/* Camera Viewport Box */}
      <View style={styles.cameraBox}>
        <View style={styles.cameraTopHud}>
          <StatusBadge label="LIVE CAM-01" color="#10b981" bgColor="#064e3b" />
          <Text style={styles.hudText}>
            {telemetry.temperature}°C · Ẩm đất {telemetry.soilMoisture}%
          </Text>
        </View>

        {/* Live Camera Feed (MJPEG via WebView) + Bounding Box Overlay */}
        <View style={styles.gardenPreview}>
          {!streamError && cameraStreamUrl ? (
            <View style={{ width: '100%', height: 210 }}>
              <WebView
                originWhitelist={['*']}
                mixedContentMode="always"
                allowsInlineMediaPlayback
                javaScriptEnabled
                source={{ uri: cameraStreamUrl }}
                style={{ flex: 1, backgroundColor: '#020617' }}
                scrollEnabled={false}
                onError={() => setStreamError(true)}
              />
            </View>
          ) : (
            <View style={styles.fallbackPreview}>
              <Ionicons name="leaf" size={56} color="#22c55e" />
              <Text style={styles.previewTitle}>{GARDEN_INFO.cameraName}</Text>
              <Text style={styles.previewSub} numberOfLines={1}>
                Stream: {cameraStreamUrl}
              </Text>
              <Text style={styles.fallbackHint}>
                (Đang hiển thị khung mô phỏng khi ngoài mạng nội bộ)
              </Text>
            </View>
          )}

          {cameraMode === 'pest_detection' && pest && (
            <View style={[styles.bbox, { borderColor: pest.color }]}>
              <Text style={[styles.bboxLabel, { backgroundColor: pest.color }]}>
                {pest.name} ({latestScan.confidence}%)
              </Text>
            </View>
          )}
        </View>

        <TouchableOpacity
          disabled={isScanningPest}
          onPress={() => runPestScan(null)}
          style={[styles.scanButton, { backgroundColor: colors.aiAccent }]}
        >
          {isScanningPest ? (
            <ActivityIndicator size="small" color="#ffffff" />
          ) : (
            <Ionicons name="scan" size={18} color="#ffffff" />
          )}
          <Text style={styles.scanBtnText}>
            {isScanningPest ? 'Đang quét AI...' : 'Chụp & Nhận diện sâu bệnh ngay'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Bounding Box Legend */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
      >
        <Text style={[styles.cardTitle, { color: colors.text }]}>
          Chú thích Bounding Box (Lớp đối tượng nhận diện)
        </Text>
        <View style={styles.legendList}>
          {PEST_CATALOG.map((item) => (
            <View
              key={item.id}
              style={[
                styles.legendRow,
                { backgroundColor: colors.cardAlt, borderColor: colors.border },
              ]}
            >
              <View style={[styles.legendSwatch, { backgroundColor: item.color }]} />
              <View style={styles.legendBody}>
                <View style={styles.legendHeader}>
                  <Text style={[styles.legendName, { color: colors.text }]}>
                    {item.name}
                  </Text>
                  <Text style={[styles.legendSeverity, { color: item.color }]}>
                    {item.severity}
                  </Text>
                </View>
                <Text
                  style={[styles.legendDesc, { color: colors.textMuted }]}
                  numberOfLines={2}
                >
                  {item.symptoms}
                </Text>
              </View>
            </View>
          ))}
        </View>
      </View>

      {/* Quick Scenario Test Buttons */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
      >
        <Text style={[styles.cardTitle, { color: colors.text }]}>
          Kiểm thử nhanh các lớp bệnh Cải bẹ xanh
        </Text>
        <View style={styles.chipRow}>
          {PEST_CATALOG.map((item) => (
            <TouchableOpacity
              key={item.id}
              disabled={isScanningPest}
              onPress={() => {
                setCameraMode('pest_detection');
                runPestScan(item.id);
              }}
              style={[
                styles.scenarioChip,
                { backgroundColor: colors.cardAlt, borderColor: colors.border },
              ]}
            >
              <Text style={{ fontSize: 11, fontWeight: '600', color: colors.text }}>
                {item.name}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* AI Result Card */}
      {latestScan && (
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.card,
              borderColor: isHealthy ? '#10b98166' : '#f43f5e66',
            },
          ]}
        >
          <View style={styles.cameraTopHud}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>
              Kết quả chẩn đoán AI
            </Text>
            <StatusBadge
              label={`${latestScan.confidence}% · ${latestScan.inferenceMs}ms`}
              color={isHealthy ? '#10b981' : '#f43f5e'}
            />
          </View>
          <Text style={[styles.pestResultName, { color: colors.text }]}>
            {pest?.name}
          </Text>
          <Text style={[styles.bodyText, { color: colors.textMuted }]}>
            Triệu chứng: {pest?.symptoms}
          </Text>
          <Text style={[styles.treatText, { color: colors.accent }]}>
            Xử lý: {pest?.treatment}
          </Text>
          <Text style={[styles.timeText, { color: colors.textMuted }]}>
            Thời điểm quét: {formatTime(latestScan.timestamp)}
          </Text>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 14, paddingBottom: 28, gap: 12 },
  modeBar: {
    flexDirection: 'row',
    borderRadius: 14,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  modeBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: 10,
  },
  cameraBox: {
    borderRadius: 16,
    backgroundColor: '#052e16',
    borderWidth: 1,
    borderColor: '#14532d',
    padding: 12,
    gap: 10,
  },
  cameraTopHud: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  hudText: {
    color: '#d1fae5',
    fontSize: 11,
    fontWeight: '600',
  },
  gardenPreview: {
    height: 190,
    borderRadius: 12,
    backgroundColor: '#022c22',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    padding: 12,
  },
  previewTitle: {
    color: '#ecfdf5',
    fontSize: 13,
    fontWeight: '700',
    marginTop: 6,
  },
  previewSub: {
    color: '#6ee7b7',
    fontSize: 10,
    marginTop: 2,
  },
  cameraImage: {
    width: '100%',
    height: '100%',
    borderRadius: 12,
  },
  fallbackPreview: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  fallbackHint: {
    color: '#94a3b8',
    fontSize: 10,
    marginTop: 4,
  },
  legendList: {
    gap: 8,
    marginTop: 4,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  legendSwatch: {
    width: 14,
    height: 14,
    borderRadius: 4,
    marginTop: 2,
  },
  legendBody: {
    flex: 1,
    gap: 2,
  },
  legendHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  legendName: {
    fontSize: 12,
    fontWeight: '700',
    flex: 1,
  },
  legendSeverity: {
    fontSize: 10,
    fontWeight: '700',
  },
  legendDesc: {
    fontSize: 11,
    lineHeight: 15,
  },
  bbox: {
    position: 'absolute',
    bottom: 14,
    left: 14,
    right: 14,
    borderWidth: 2,
    borderRadius: 8,
    padding: 4,
    alignItems: 'flex-start',
  },
  bboxLabel: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '700',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    overflow: 'hidden',
  },
  scanButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 11,
    borderRadius: 12,
  },
  scanBtnText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 6,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  scenarioChip: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  pestResultName: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: 4,
  },
  bodyText: { fontSize: 12, lineHeight: 18 },
  treatText: { fontSize: 12, fontWeight: '600', lineHeight: 18 },
  timeText: { fontSize: 10, marginTop: 2 },
});
