/*
 * Firmware ESP32-S3 DevKit (USB Serial / UART 115200 + tùy chọn WiFi HTTP)
 * Smart Garden Mô hình 1 & Mô hình 2
 *
 * Chế độ mặc định (USE_WIFI = 0):
 *  - Truyền nhận 2 chiều trực tiếp qua dây USB (COM port, 115200 baud) với Backend Python.
 *  - KHÔNG cần kết nối WiFi hay gọi HTTP API từ ESP32.
 *  - Nếu muốn dùng thêm WiFi HTTP như cũ, đổi #define USE_WIFI 1.
 *
 * Phần cứng theo sơ đồ chân:
 *  - Bus I2C chung (SDA = GPIO8, SCL = GPIO9):
 *      + AHT20 / DHT20 (0x38): Nhiệt độ & độ ẩm không khí
 *      + BH1750        (0x23): Cường độ ánh sáng (lux)
 *      + OLED SSD1306  (0x3C): Màn hình 128x64
 *  - Cảm biến độ ẩm đất điện dung (Analog ADC - đất càng ướt ADC càng nhỏ):
 *      + Mô hình 1 (MH1): GPIO7
 *      + Mô hình 2 (MH2): GPIO18
 *  - Driver L298N #1 (2 kênh, nguồn riêng 5V >= 2A nối chung GND):
 *      + Kênh A (Quạt DC 5V - OUT1/OUT2): ENA = GPIO17 (PWM 1kHz, 8-bit), IN1 = GPIO16, IN2 = GPIO15
 *      + Kênh B (Bơm 1 DC 5V - OUT3/OUT4): ENB = GPIO4  (PWM 1kHz, 8-bit), IN3 = GPIO6,  IN4 = GPIO5
 *  - Driver L298N #2 (Máy bơm nổi 12V - nguồn 12V nối chung GND):
 *      + Kênh A (Bơm 2 / Bơm nổi 12V): ENA = GPIO10 (PWM 1kHz, 8-bit), IN1 = GPIO11, IN2 = GPIO12
 *  - Servo 180 độ:
 *      + Tín hiệu PWM 50Hz: GPIO14 (nguồn 5V ngoài ổn định, nối chung GND)
 *  - Nút BOOT trên board (GPIO0): Nhấn = ALL OFF (tắt khẩn cấp quạt, bơm & đóng servo)
 *
 * Thư viện Arduino cần cài:
 *  - ArduinoJson (v6 hoặc v7)
 *  - Adafruit AHTX0
 *  - BH1750 (by Christopher Laws)
 *  - Adafruit GFX Library & Adafruit SSD1306
 */

#include <Wire.h>
#include <ArduinoJson.h>
#include <Adafruit_AHTX0.h>
#include <BH1750.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

// ===================== CHẾ ĐỘ KẾT NỐI =====================
// 0 = Truyền qua dây USB Serial (khuyên dùng khi không dùng WiFi/API trên ESP32)
// 1 = Kết nối WiFi HTTP REST song song với USB Serial
#define USE_WIFI 0

#if USE_WIFI == 1
  #include <WiFi.h>
  #include <HTTPClient.h>
  const char* WIFI_SSID     = "BDU Phong Hoc B 2.4";
  const char* WIFI_PASSWORD = "HocHoiHieuHanh";
  const char* SERVER_URL    = "http://192.168.69.118:8000/api/v1";
  const char* DEVICE_KEY    = "esp32-secret-key-change-me";
#endif

// ===================== CẤU HÌNH MÔ HÌNH =====================
// Đổi thành 1 cho Mô hình 1 (GPIO7) hoặc 2 cho Mô hình 2 (GPIO18)
#define MODEL_NUMBER 1

#if MODEL_NUMBER == 1
  const char* DEVICE_CODE = "esp32-node-01";
  #define SOIL_ADC_PIN 7
#else
  const char* DEVICE_CODE = "esp32-node-02";
  #define SOIL_ADC_PIN 18
#endif

// ===================== ĐỊNH NGHĨA CHÂN ESP32-S3 =====================
// I2C chung bus
#define I2C_SDA_PIN 8
#define I2C_SCL_PIN 9

// Driver L298N - Kênh A: Quạt DC 5V (tháo jumper ENA)
#define L298_ENA_PIN 17
#define L298_IN1_PIN 16
#define L298_IN2_PIN 15

// Driver L298N - Kênh B: Bơm 1 DC 5V (tháo jumper ENB)
#define L298_ENB_PIN 4
#define L298_IN3_PIN 6
#define L298_IN4_PIN 5

// Cấu hình Relay nếu Bơm 1 dùng module Relay thay cho L298N:
// - PUMP1_USE_RELAY = 0: dùng L298N PWM (GPIO4/5/6)
// - PUMP1_USE_RELAY = 1: dùng Relay kích mức LOW (PUMP1_RELAY_ACTIVE_LOW = 1) hoặc HIGH (0)
#define PUMP1_USE_RELAY        0
#define PUMP1_RELAY_PIN        4
#define PUMP1_RELAY_ACTIVE_LOW 1

// Driver L298N #2 - Kênh A: Máy bơm nổi 12V (pump_2 / spray-01 / pump_12v)
#define PUMP2_USE_L298N        1
#define PUMP2_L298_ENA_PIN     10
#define PUMP2_L298_IN1_PIN     11
#define PUMP2_L298_IN2_PIN     12

// Tùy chọn dự phòng nếu Bơm 2 dùng 1 chân Relay/PWM đơn (khi PUMP2_USE_L298N = 0)
#define PUMP2_PIN              -1
#define PUMP2_USE_RELAY        1
#define PUMP2_RELAY_ACTIVE_LOW 1

// Servo 180 độ (đã đổi từ GPIO36 -> GPIO14 để tránh chân Octal PSRAM 35-37 trên ESP32-S3, PWM 50Hz)
#define SERVO_PIN              14
#define SERVO_PWM_FREQ_HZ      50
#define SERVO_PWM_RES_BITS     14
#define SERVO_PWM_MIN_US       500
#define SERVO_PWM_MAX_US       2400
#define SERVO_DEFAULT_ANGLE    90
#define SERVO_CLOSE_ANGLE      0

// Nút BOOT trên board -> ALL OFF
#define BOOT_BTN_PIN 0

// PWM 1 kHz, 8-bit (0..255) cho Quạt & Bơm; kênh 3 (50Hz, 14-bit) cho Servo 180°
#define PWM_FREQ_HZ   1000
#define PWM_RES_BITS  8
#define PWM_CH_FAN    0
#define PWM_CH_PUMP1  1
#define PWM_CH_PUMP2  2
#define PWM_CH_SERVO  3

// Hiệu chuẩn cảm biến đất điện dung (đất càng ướt ADC càng nhỏ)
#define SOIL_DRY_ADC 3200
#define SOIL_WET_ADC 1300

// Chu kỳ gửi cảm biến qua USB Serial (5 giây/lần để Web cập nhật realtime)
const unsigned long TELEMETRY_INTERVAL_MS = 5000;

// OLED 128x64 (ép xung I2C 100kHz ổn định trên bus dùng chung với AHT20 + BH1750)
#define SCREEN_WIDTH  128
#define SCREEN_HEIGHT 64
#define OLED_I2C_ADDR 0x3C
Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, -1, 100000UL, 100000UL);
Adafruit_AHTX0 aht;
BH1750 lightMeter(0x23);

bool ahtReady = false;
bool bh1750Ready = false;
bool oledReady = false;
uint8_t detectedOledAddr = 0;
String i2cFoundList = "";

// Trạng thái thiết bị & cường độ (%)
bool fanOn = false;
int fanIntensity = 0;

bool pump1On = false;
int pump1Intensity = 0;
unsigned long pump1StopAtMs = 0;

bool pump2On = false;
int pump2Intensity = 0;
unsigned long pump2StopAtMs = 0;

bool servoOn = false;
int servoAngle = 0;      // 0..180 độ
int servoIntensity = 0;  // 0..100% quy đổi theo góc

unsigned long lastTelemetryMs = 0;
String serialRxBuffer = "";

String currentMode = USE_WIFI ? "USB+WIFI" : "USB_SERIAL";
String currentStage = "vegetative";
float lastTemp = 0.0f;
float lastHum  = 0.0f;
float lastLux  = 0.0f;
float lastSoil = 0.0f;
int lastSoilAdc = 0;

// ===================== HÀM PWM TƯƠNG THÍCH ESP32 CORE v2/v3 =====================
void setupPwmPin(uint8_t pin, uint8_t channel) {
#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
  ledcAttach(pin, PWM_FREQ_HZ, PWM_RES_BITS);
#else
  ledcSetup(channel, PWM_FREQ_HZ, PWM_RES_BITS);
  ledcAttachPin(pin, channel);
#endif
}

void writePwmPin(uint8_t pin, uint8_t channel, uint8_t duty) {
#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
  ledcWrite(pin, duty);
#else
  ledcWrite(channel, duty);
#endif
}

uint8_t intensityToPwm(int intensityPct) {
  int clamped = constrain(intensityPct, 0, 100);
  return (uint8_t)map(clamped, 0, 100, 0, 255);
}

// ===================== ĐIỀU KHIỂN QUẠT & 2 MÁY BƠM =====================
void setFan(bool enable, int intensityPct = 100) {
  if (enable) {
    fanIntensity = (intensityPct > 0) ? constrain(intensityPct, 1, 100) : 100;
    fanOn = true;
    digitalWrite(L298_IN1_PIN, HIGH);
    digitalWrite(L298_IN2_PIN, LOW);
    writePwmPin(L298_ENA_PIN, PWM_CH_FAN, intensityToPwm(fanIntensity));
  } else {
    fanOn = false;
    fanIntensity = 0;
    digitalWrite(L298_IN1_PIN, LOW);
    digitalWrite(L298_IN2_PIN, LOW);
    writePwmPin(L298_ENA_PIN, PWM_CH_FAN, 0);
  }
}

void setPump1(bool enable, int durationSec = 0, int intensityPct = 100) {
  if (enable) {
    pump1Intensity = (intensityPct > 0) ? constrain(intensityPct, 1, 100) : 100;
    pump1On = true;
#if PUMP1_USE_RELAY == 1
    digitalWrite(PUMP1_RELAY_PIN, PUMP1_RELAY_ACTIVE_LOW ? LOW : HIGH);
#else
    digitalWrite(L298_IN3_PIN, HIGH);
    digitalWrite(L298_IN4_PIN, LOW);
    writePwmPin(L298_ENB_PIN, PWM_CH_PUMP1, intensityToPwm(pump1Intensity));
#endif
    pump1StopAtMs = (durationSec > 0) ? (millis() + (unsigned long)durationSec * 1000UL) : 0;
  } else {
    pump1On = false;
    pump1Intensity = 0;
#if PUMP1_USE_RELAY == 1
    digitalWrite(PUMP1_RELAY_PIN, PUMP1_RELAY_ACTIVE_LOW ? HIGH : LOW);
#else
    digitalWrite(L298_IN3_PIN, LOW);
    digitalWrite(L298_IN4_PIN, LOW);
    writePwmPin(L298_ENB_PIN, PWM_CH_PUMP1, 0);
#endif
    pump1StopAtMs = 0;
  }
}

void setPump2(bool enable, int durationSec = 0, int intensityPct = 100) {
  if (enable) {
    pump2Intensity = (intensityPct > 0) ? constrain(intensityPct, 1, 100) : 100;
    pump2On = true;
#if PUMP2_USE_L298N == 1
    digitalWrite(PUMP2_L298_IN1_PIN, HIGH);
    digitalWrite(PUMP2_L298_IN2_PIN, LOW);
    writePwmPin(PUMP2_L298_ENA_PIN, PWM_CH_PUMP2, intensityToPwm(pump2Intensity));
#else
    if (PUMP2_PIN >= 0) {
#if PUMP2_USE_RELAY == 1
      digitalWrite(PUMP2_PIN, PUMP2_RELAY_ACTIVE_LOW ? LOW : HIGH);
#else
      writePwmPin(PUMP2_PIN, PWM_CH_PUMP2, intensityToPwm(pump2Intensity));
#endif
    }
#endif
    pump2StopAtMs = (durationSec > 0) ? (millis() + (unsigned long)durationSec * 1000UL) : 0;
  } else {
    pump2On = false;
    pump2Intensity = 0;
#if PUMP2_USE_L298N == 1
    digitalWrite(PUMP2_L298_IN1_PIN, LOW);
    digitalWrite(PUMP2_L298_IN2_PIN, LOW);
    writePwmPin(PUMP2_L298_ENA_PIN, PWM_CH_PUMP2, 0);
#else
    if (PUMP2_PIN >= 0) {
#if PUMP2_USE_RELAY == 1
      digitalWrite(PUMP2_PIN, PUMP2_RELAY_ACTIVE_LOW ? HIGH : LOW);
#else
      writePwmPin(PUMP2_PIN, PWM_CH_PUMP2, 0);
#endif
    }
#endif
    pump2StopAtMs = 0;
  }
}

// ===================== ĐIỀU KHIỂN SERVO 180 ĐỘ (GPIO36) =====================
void setupServoPwm() {
#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
  ledcAttach(SERVO_PIN, SERVO_PWM_FREQ_HZ, SERVO_PWM_RES_BITS);
#else
  ledcSetup(PWM_CH_SERVO, SERVO_PWM_FREQ_HZ, SERVO_PWM_RES_BITS);
  ledcAttachPin(SERVO_PIN, PWM_CH_SERVO);
#endif
}

void writeServoAngle(int angleDeg) {
  int clamped = constrain(angleDeg, 0, 180);
  uint32_t maxDuty = (1UL << SERVO_PWM_RES_BITS) - 1;
  uint32_t pulseUs = map(clamped, 0, 180, SERVO_PWM_MIN_US, SERVO_PWM_MAX_US);
  uint32_t duty = (uint32_t)((uint64_t)pulseUs * maxDuty / 20000ULL);
#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
  ledcWrite(SERVO_PIN, duty);
#else
  ledcWrite(PWM_CH_SERVO, duty);
#endif
}

void setServo(bool enable, int value = -1, bool isAngle = false) {
  if (enable) {
    if (isAngle && value >= 0) {
      servoAngle = constrain(value, 0, 180);
    } else if (value > 0) {
      servoAngle = map(constrain(value, 1, 100), 0, 100, 0, 180);
    } else {
      servoAngle = SERVO_DEFAULT_ANGLE;
    }
    servoIntensity = constrain((int)round(servoAngle * 100.0f / 180.0f), 1, 100);
    servoOn = (servoAngle > 0);
    if (!servoOn) {
      servoIntensity = 0;
    }
    writeServoAngle(servoAngle);
  } else {
    servoOn = false;
    servoAngle = SERVO_CLOSE_ANGLE;
    servoIntensity = 0;
    writeServoAngle(SERVO_CLOSE_ANGLE);
  }
}

void allOff() {
  setFan(false);
  setPump1(false);
  setPump2(false);
  setServo(false);
  currentMode = "ALL_OFF";
  Serial.println("{\"type\":\"log\",\"level\":\"warning\",\"message\":\"Nut BOOT (GPIO0) -> ALL OFF\"}");
}

// ===================== HIỂN THỊ OLED SSD1306 (0x3C) =====================
void scanI2CBus() {
  i2cFoundList = "";
  for (uint8_t addr = 1; addr < 127; addr++) {
    Wire.beginTransmission(addr);
    uint8_t err = Wire.endTransmission();
    if (err == 0) {
      char buf[8];
      snprintf(buf, sizeof(buf), "0x%02X ", addr);
      i2cFoundList += buf;
    }
  }
  if (i2cFoundList.length() == 0) {
    i2cFoundList = "NONE";
  } else {
    i2cFoundList.trim();
  }
  Serial.printf("{\"type\":\"log\",\"level\":\"info\",\"message\":\"I2C scan (SDA=%d,SCL=%d): %s\"}\n",
                I2C_SDA_PIN, I2C_SCL_PIN, i2cFoundList.c_str());
}

void updateOled() {
  if (!oledReady) return;

  float safeTemp = isnan(lastTemp) ? 0.0f : lastTemp;
  float safeHum  = isnan(lastHum)  ? 0.0f : lastHum;
  float safeSoil = isnan(lastSoil) ? 0.0f : lastSoil;
  float safeLux  = isnan(lastLux)  ? 0.0f : lastLux;

  display.clearDisplay();
  display.setTextWrap(false);
  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);

  display.setCursor(0, 0);
  display.printf("MH%d | %s", MODEL_NUMBER, currentMode.c_str());

  display.setCursor(0, 12);
  display.printf("GD: %.16s", currentStage.c_str());

  display.setCursor(0, 25);
  if (ahtReady) {
    display.printf("T:%.1fC  H:%.1f%%", safeTemp, safeHum);
  } else {
    display.print("AHT20: LOI / 0x38");
  }

  display.setCursor(0, 38);
  if (bh1750Ready) {
    display.printf("Dat:%.0f%% Lux:%.0f", safeSoil, safeLux);
  } else {
    display.printf("Dat:%.0f%% Lux:ERR", safeSoil);
  }

  display.setCursor(0, 52);
  display.printf("Q:%d B1:%d B2:%d S:%d", fanIntensity, pump1Intensity, pump2Intensity, servoAngle);

  display.display();
}

float readSoilMoisturePercent(int& rawAdc) {
  rawAdc = analogRead(SOIL_ADC_PIN); // 12-bit ADC: 0..4095, đất càng ướt ADC càng nhỏ
  long mapped = map(rawAdc, SOIL_DRY_ADC, SOIL_WET_ADC, 0, 100);
  return (float)constrain(mapped, 0L, 100L);
}

// ===================== GỬI ACK & TELEMETRY QUA USB SERIAL =====================
void sendSerialAck(long cmdId, const char* statusStr, const char* msg) {
  if (cmdId <= 0) return;
  StaticJsonDocument<256> ackDoc;
  ackDoc["type"] = "ack";
  ackDoc["command_id"] = cmdId;
  ackDoc["device_code"] = DEVICE_CODE;
  ackDoc["status"] = statusStr;
  ackDoc["message"] = msg;
  serializeJson(ackDoc, Serial);
  Serial.println();
}

#if USE_WIFI == 1
void sendHttpAck(long cmdId, const char* statusStr, const char* msg) {
  if (cmdId <= 0 || WiFi.status() != WL_CONNECTED) return;
  HTTPClient ackHttp;
  String ackUrl = String(SERVER_URL) + "/actions/" + String(cmdId) + "/ack";
  ackHttp.begin(ackUrl);
  ackHttp.addHeader("Content-Type", "application/json");
  ackHttp.addHeader("X-Device-Code", DEVICE_CODE);
  ackHttp.addHeader("X-Device-Key", DEVICE_KEY);

  StaticJsonDocument<256> ackDoc;
  ackDoc["status"] = statusStr;
  ackDoc["message"] = msg;
  String ackBody;
  serializeJson(ackDoc, ackBody);
  ackHttp.POST(ackBody);
  ackHttp.end();
}
#endif

bool isOnAction(const char* actionStr, int pwmVal, int intensityVal) {
  if (actionStr) {
    if (strcasecmp(actionStr, "on") == 0 || strcasecmp(actionStr, "start") == 0 || strcasecmp(actionStr, "run") == 0) {
      return true;
    }
    if (strcasecmp(actionStr, "off") == 0 || strcasecmp(actionStr, "stop") == 0) {
      return false;
    }
  }
  if (pwmVal == 0 || intensityVal == 0) return false;
  return true;
}

void executeCommand(long cmdId, const char* actuator, const char* action, int durationSec, int intensityPct, int pwmVal = -1, int angleVal = -1) {
  if (!actuator) return;
  int effectiveIntensity = intensityPct;
  if (effectiveIntensity < 0 && pwmVal >= 0) {
    effectiveIntensity = map(constrain(pwmVal, 0, 255), 0, 255, 0, 100);
  }
  bool turnOn = isOnAction(action, pwmVal, effectiveIntensity);
  if (strcasecmp(actuator, "servo") == 0 || strcasecmp(actuator, "servo-01") == 0 ||
      strcasecmp(actuator, "servo180") == 0 || strcasecmp(actuator, "servo_180") == 0) {
    if (angleVal == 0 && (!action || strlen(action) == 0)) {
      turnOn = false;
    } else if (angleVal > 0 && (!action || strlen(action) == 0)) {
      turnOn = true;
    }
  }
  int resolvedIntensity = turnOn ? ((effectiveIntensity > 0) ? effectiveIntensity : 100) : 0;
  char msgBuf[96];

  if (strcasecmp(actuator, "fan") == 0 || strcasecmp(actuator, "fan-01") == 0) {
    setFan(turnOn, resolvedIntensity);
    snprintf(msgBuf, sizeof(msgBuf), "Fan %s (%d%%)", turnOn ? "ON" : "OFF", fanIntensity);
  } else if (strcasecmp(actuator, "pump") == 0 || strcasecmp(actuator, "pump_1") == 0 || strcasecmp(actuator, "pump-01") == 0) {
    setPump1(turnOn, turnOn ? durationSec : 0, resolvedIntensity);
    snprintf(msgBuf, sizeof(msgBuf), "Pump1 %s (%d%%)", turnOn ? "ON" : "OFF", pump1Intensity);
  } else if (strcasecmp(actuator, "pump_2") == 0 || strcasecmp(actuator, "spray-01") == 0 ||
             strcasecmp(actuator, "pump-02") == 0 || strcasecmp(actuator, "pump_12v") == 0 ||
             strcasecmp(actuator, "pump-12v") == 0 || strcasecmp(actuator, "surface_pump") == 0) {
    setPump2(turnOn, turnOn ? durationSec : 0, resolvedIntensity);
    snprintf(msgBuf, sizeof(msgBuf), "Pump2 12V %s (%d%%)", turnOn ? "ON" : "OFF", pump2Intensity);
  } else if (strcasecmp(actuator, "servo") == 0 || strcasecmp(actuator, "servo-01") == 0 ||
             strcasecmp(actuator, "servo180") == 0 || strcasecmp(actuator, "servo_180") == 0) {
    if (turnOn) {
      if (angleVal >= 0) {
        setServo(true, angleVal, true);
      } else {
        setServo(true, effectiveIntensity, false);
      }
    } else {
      setServo(false);
    }
    snprintf(msgBuf, sizeof(msgBuf), "Servo180 %s (%d deg)", servoOn ? "ON" : "OFF", servoAngle);
  } else {
    snprintf(msgBuf, sizeof(msgBuf), "Actuator %s logged", actuator);
  }

  sendSerialAck(cmdId, "acked", msgBuf);
#if USE_WIFI == 1
  sendHttpAck(cmdId, "acked", msgBuf);
#endif
  updateOled();
}

void sendTelemetryJsonOverSerial() {
  StaticJsonDocument<768> doc;
  doc["type"] = "telemetry";
  doc["device_code"] = DEVICE_CODE;
  doc["soil_moisture"] = lastSoil;
  doc["soil_raw_adc"] = lastSoilAdc;
  doc["temperature"] = lastTemp;
  doc["air_humidity"] = lastHum;
  doc["light_intensity"] = lastLux;
  doc["fan_on"] = fanOn;
  doc["fan_intensity"] = fanIntensity;
  doc["pump_1_on"] = pump1On;
  doc["pump_1_intensity"] = pump1Intensity;
  doc["pump_2_on"] = pump2On;
  doc["pump_2_intensity"] = pump2Intensity;
  doc["servo_on"] = servoOn;
  doc["servo_angle"] = servoAngle;
  doc["servo_intensity"] = servoIntensity;
  doc["firmware_version"] = "esp32s3-usb-2.1.0";

  serializeJson(doc, Serial);
  Serial.println();
}

void collectAndSendTelemetry() {
  if (ahtReady) {
    sensors_event_t humidityEvent, tempEvent;
    if (aht.getEvent(&humidityEvent, &tempEvent)) {
      lastTemp = tempEvent.temperature;
      lastHum  = humidityEvent.relative_humidity;
    } else {
      Serial.println("{\"type\":\"log\",\"level\":\"error\",\"message\":\"Loi doc AHT20 (0x38)\"}");
    }
  }

  if (bh1750Ready) {
    float lux = lightMeter.readLightLevel();
    if (lux >= 0) {
      lastLux = lux;
    }
  }

  lastSoil = readSoilMoisturePercent(lastSoilAdc);

  // Luôn xuất JSON chuẩn qua dây USB Serial để Backend đọc trực tiếp
  sendTelemetryJsonOverSerial();

#if USE_WIFI == 1
  if (WiFi.status() == WL_CONNECTED) {
    StaticJsonDocument<768> doc;
    doc["device_code"] = DEVICE_CODE;
    doc["soil_moisture"] = lastSoil;
    doc["temperature"] = lastTemp;
    doc["air_humidity"] = lastHum;
    doc["light_intensity"] = lastLux;
    doc["soil_raw_adc"] = lastSoilAdc;
    doc["fan_on"] = fanOn;
    doc["fan_intensity"] = fanIntensity;
    doc["pump_1_on"] = pump1On;
    doc["pump_1_intensity"] = pump1Intensity;
    doc["pump_2_on"] = pump2On;
    doc["pump_2_intensity"] = pump2Intensity;
    doc["servo_on"] = servoOn;
    doc["servo_angle"] = servoAngle;
    doc["servo_intensity"] = servoIntensity;
    doc["ip_address"] = WiFi.localIP().toString();
    doc["firmware_version"] = "esp32s3-wifi-2.1.0";

    String payload;
    serializeJson(doc, payload);

    HTTPClient http;
    http.begin(String(SERVER_URL) + "/sensors/telemetry");
    http.addHeader("Content-Type", "application/json");
    http.addHeader("X-Device-Key", DEVICE_KEY);

    int code = http.POST(payload);
    if (code == 200) {
      String resp = http.getString();
      StaticJsonDocument<2048> respDoc;
      if (!deserializeJson(respDoc, resp)) {
        const char* stage = respDoc["stage_code"] | "vegetative";
        currentStage = String(stage);
        currentMode = "AUTO_AI";

        JsonArray cmds = respDoc["commands"].as<JsonArray>();
        for (JsonObject cmd : cmds) {
          long cmdId = cmd["id"] | 0L;
          const char* actuator = cmd["actuator"];
          const char* action = cmd["action"];
          int durationSec = cmd["duration_sec"] | 0;
          int intensityPct = cmd.containsKey("intensity") ? (int)cmd["intensity"] : -1;
          int pwmVal = cmd.containsKey("pwm_duty") ? (int)cmd["pwm_duty"] : (cmd.containsKey("pwm") ? (int)cmd["pwm"] : -1);
          int angleVal = cmd.containsKey("angle") ? (int)cmd["angle"] : -1;
          executeCommand(cmdId, actuator, action, durationSec, intensityPct, pwmVal, angleVal);
        }
      }
    }
    http.end();
  }
#endif

  updateOled();
}

// ===================== NHẬN LỆNH TỪ BACKEND QUA DÂY USB SERIAL =====================
void handleSerialLine(const String& line) {
  if (line.length() == 0 || line[0] != '{') return;

  StaticJsonDocument<2048> doc;
  DeserializationError err = deserializeJson(doc, line);
  if (err) return;

  const char* msgType = doc["type"] | "";
  if (strcmp(msgType, "stage") == 0 || strcmp(msgType, "telemetry_ack") == 0) {
    const char* stage = doc["stage_code"] | "";
    if (strlen(stage) > 0) {
      currentStage = String(stage);
      updateOled();
    }
  }

  if (strcmp(msgType, "command") == 0) {
    long cmdId = doc["id"] | 0L;
    const char* actuator = doc["actuator"] | doc["device_id"];
    const char* action = doc["action"] | doc["status"];
    int durationSec = doc["duration_sec"] | 0;
    int intensityPct = doc.containsKey("intensity") ? (int)doc["intensity"] : -1;
    int pwmVal = doc.containsKey("pwm_duty") ? (int)doc["pwm_duty"] : (doc.containsKey("pwm") ? (int)doc["pwm"] : -1);
    int angleVal = doc.containsKey("angle") ? (int)doc["angle"] : -1;
    executeCommand(cmdId, actuator, action, durationSec, intensityPct, pwmVal, angleVal);
    sendTelemetryJsonOverSerial();
  } else if (strcmp(msgType, "commands") == 0) {
    JsonArray cmds = doc["commands"].as<JsonArray>();
    for (JsonObject cmd : cmds) {
      long cmdId = cmd["id"] | 0L;
      const char* actuator = cmd["actuator"] | cmd["device_id"];
      const char* action = cmd["action"] | cmd["status"];
      int durationSec = cmd["duration_sec"] | 0;
      int intensityPct = cmd.containsKey("intensity") ? (int)cmd["intensity"] : -1;
      int pwmVal = cmd.containsKey("pwm_duty") ? (int)cmd["pwm_duty"] : (cmd.containsKey("pwm") ? (int)cmd["pwm"] : -1);
      int angleVal = cmd.containsKey("angle") ? (int)cmd["angle"] : -1;
      executeCommand(cmdId, actuator, action, durationSec, intensityPct, pwmVal, angleVal);
    }
    if (cmds.size() > 0) {
      sendTelemetryJsonOverSerial();
    }
  } else if (strcmp(msgType, "ping") == 0) {
    Serial.printf("{\"type\":\"pong\",\"device_code\":\"%s\"}\n", DEVICE_CODE);
  }
}

void pollSerialCommands() {
  while (Serial.available() > 0) {
    char ch = (char)Serial.read();
    if (ch == '\n' || ch == '\r') {
      if (serialRxBuffer.length() > 0) {
        serialRxBuffer.trim();
        handleSerialLine(serialRxBuffer);
        serialRxBuffer = "";
      }
    } else if (serialRxBuffer.length() < 2048) {
      serialRxBuffer += ch;
    }
  }
}

void setup() {
  Serial.setRxBufferSize(2048);
  Serial.begin(115200);
  unsigned long waitSerialStart = millis();
  while (!Serial && (millis() - waitSerialStart < 1500)) {
    delay(10);
  }

  // Nút BOOT (GPIO0) kéo lên nội
  pinMode(BOOT_BTN_PIN, INPUT_PULLUP);

  // Cấu hình chân Quạt (L298N Ch.A)
  pinMode(L298_IN1_PIN, OUTPUT);
  pinMode(L298_IN2_PIN, OUTPUT);
  setupPwmPin(L298_ENA_PIN, PWM_CH_FAN);

  // Cấu hình chân Bơm 1 (L298N Ch.B hoặc Relay)
#if PUMP1_USE_RELAY == 1
  pinMode(PUMP1_RELAY_PIN, OUTPUT);
#else
  pinMode(L298_IN3_PIN, OUTPUT);
  pinMode(L298_IN4_PIN, OUTPUT);
  setupPwmPin(L298_ENB_PIN, PWM_CH_PUMP1);
#endif

  // Cấu hình chân Bơm 2 / Máy bơm nổi 12V (L298N #2 hoặc Relay/PWM đơn)
#if PUMP2_USE_L298N == 1
  if (PUMP2_L298_ENA_PIN == I2C_SCL_PIN || PUMP2_L298_ENA_PIN == I2C_SDA_PIN) {
    Serial.println("{\"type\":\"log\",\"level\":\"warning\",\"message\":\"Canh bao: PUMP2_L298_ENA_PIN (GPIO9) dang trung chan I2C_SCL_PIN!\"}");
  }
  pinMode(PUMP2_L298_IN1_PIN, OUTPUT);
  pinMode(PUMP2_L298_IN2_PIN, OUTPUT);
  setupPwmPin(PUMP2_L298_ENA_PIN, PWM_CH_PUMP2);
#else
  if (PUMP2_PIN >= 0) {
#if PUMP2_USE_RELAY == 1
    pinMode(PUMP2_PIN, OUTPUT);
#else
    setupPwmPin(PUMP2_PIN, PWM_CH_PUMP2);
#endif
  }
#endif

  // Cấu hình chân Servo 180 độ (GPIO14, PWM 50Hz)
  setupServoPwm();

  setFan(false);
  setPump1(false);
  setPump2(false);
  setServo(false);

  // ADC độ phân giải 12-bit cho cảm biến độ ẩm đất
  analogReadResolution(12);

  // Khởi tạo bus I2C chung (SDA = GPIO8, SCL = GPIO9) với tốc độ 100kHz ổn định
  delay(150); // Chờ ổn định nguồn 3.3V cho charge-pump của OLED
  Wire.begin(I2C_SDA_PIN, I2C_SCL_PIN);
  Wire.setClock(100000UL);

  scanI2CBus();

  // Truyền periphBegin=false để Adafruit_SSD1306 KHÔNG gọi lại Wire.begin() ghi đè chân GPIO8/GPIO9
  if (display.begin(SSD1306_SWITCHCAPVCC, OLED_I2C_ADDR, true, false)) {
    oledReady = true;
    detectedOledAddr = OLED_I2C_ADDR;
  } else if (display.begin(SSD1306_SWITCHCAPVCC, 0x3D, true, false)) {
    oledReady = true;
    detectedOledAddr = 0x3D;
  }

  if (oledReady) {
    display.ssd1306_command(SSD1306_DISPLAYON);
    display.dim(false);
    display.clearDisplay();
    display.setTextWrap(false);
    display.setTextSize(1);
    display.setTextColor(SSD1306_WHITE);
    display.setCursor(0, 0);
    display.printf("Smart Garden MH%d", MODEL_NUMBER);
    display.setCursor(0, 14);
    display.printf("OLED OK @ 0x%02X", detectedOledAddr);
    display.setCursor(0, 28);
    display.printf("I2C:%s", i2cFoundList.c_str());
    display.display();
    delay(400);
  } else {
    Serial.printf("{\"type\":\"log\",\"level\":\"error\",\"message\":\"Khong tim thay OLED SSD1306 (0x3C/0x3D). I2C=%s\"}\n",
                  i2cFoundList.c_str());
  }

  ahtReady = aht.begin(&Wire, 0, 0x38);
  if (!ahtReady) {
    Serial.println("{\"type\":\"log\",\"level\":\"error\",\"message\":\"Khong tim thay AHT20 tai 0x38\"}");
  }

  if (lightMeter.begin(BH1750::CONTINUOUS_HIGH_RES_MODE, 0x23, &Wire)) {
    bh1750Ready = true;
  } else if (lightMeter.begin(BH1750::CONTINUOUS_HIGH_RES_MODE, 0x5C, &Wire)) {
    bh1750Ready = true;
    Serial.println("{\"type\":\"log\",\"level\":\"info\",\"message\":\"Da tim thay BH1750 tai dia chi 0x5C\"}");
  } else {
    bh1750Ready = false;
    Serial.println("{\"type\":\"log\",\"level\":\"error\",\"message\":\"Khong tim thay BH1750 tai 0x23 hoac 0x5C\"}");
  }

#if USE_WIFI == 1
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  unsigned long wifiStart = millis();
  while (WiFi.status() != WL_CONNECTED && (millis() - wifiStart < 8000)) {
    delay(250);
  }
#endif

  updateOled();
  // Gửi ngay bản ghi đầu tiên khi vừa cắm USB
  lastTelemetryMs = millis();
  collectAndSendTelemetry();
}

void loop() {
  // 1. Đọc lệnh điều khiển từ Backend qua dây USB Serial
  pollSerialCommands();

  // 2. Kiểm tra nút BOOT (GPIO0) -> nhấn = ALL OFF
  if (digitalRead(BOOT_BTN_PIN) == LOW) {
    delay(40);
    if (digitalRead(BOOT_BTN_PIN) == LOW) {
      allOff();
      updateOled();
      sendTelemetryJsonOverSerial();
      while (digitalRead(BOOT_BTN_PIN) == LOW) {
        delay(20);
      }
    }
  }

  // 3. Tự ngắt bơm 1 / bơm 2 không chặn loop khi hết thời gian tưới
  if (pump1On && pump1StopAtMs > 0 && (long)(millis() - pump1StopAtMs) >= 0) {
    setPump1(false);
    updateOled();
    sendTelemetryJsonOverSerial();
  }
  if (pump2On && pump2StopAtMs > 0 && (long)(millis() - pump2StopAtMs) >= 0) {
    setPump2(false);
    updateOled();
    sendTelemetryJsonOverSerial();
  }

  // 4. Gửi dữ liệu cảm biến định kỳ qua USB Serial
  if (millis() - lastTelemetryMs >= TELEMETRY_INTERVAL_MS) {
    lastTelemetryMs = millis();
    collectAndSendTelemetry();
  }
}
