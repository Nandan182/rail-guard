/*
  =============================================================================
  RailGuard — Production ESP8266 NodeMCU Firmware (v1.0.0)
  =============================================================================
  Target Hardware: NodeMCU (ESP8266 ESP-12E) + MPU6050 / MPU6500 Accelerometer
  Communication: Direct Wi-Fi HTTP POST to RailGuard Backend (Port 3000)

  Architecture Invariants:
  - Physical ESP8266 connects directly to the backend API over Wi-Fi.
  - Browser NEVER pairs via Bluetooth, USB, or local serial.
  - Computes 3-Axis dynamic vibration RMS (DC gravity removed via standard deviation).
  - Transmits per-axis RMS, combined RMS, peak accelerations, sequence numbers,
    and periodic heartbeats with WiFi RSSI and uptime.

  Wiring Checklist:
  ---------------------------------------------------------------------------
  MPU6050 / 6500 Pin       ESP8266 NodeMCU Pin      Notes
  ---------------------------------------------------------------------------
  VCC                      3V3 (or 5V if board has  Check module voltage regulator
                           built-in 3.3V LDO)       (usually 3V3 safe)
  GND                      GND                      Common ground
  SCL                      D1 (GPIO 5)              I2C Clock (400 kHz fast mode)
  SDA                      D2 (GPIO 4)              I2C Data
  AD0                      GND                      Sets I2C address to 0x68
  INT                      Not connected            Polled mode (100 Hz sampling)
  =============================================================================
*/

#include <ESP8266WiFi.h>
#include <ESP8266HTTPClient.h>
#include <WiFiClient.h>
#include <WiFiClientSecure.h>
#include <Wire.h>

// =============================================================================
// USER CONFIGURATION — CONFIGURE THESE BEFORE FLASHING
// =============================================================================
const char* WIFI_SSID       = "YOUR_WIFI_SSID";       // 2.4 GHz Wi-Fi SSID (never commit real credentials)
const char* WIFI_PASS       = "YOUR_WIFI_PASSWORD";   // Wi-Fi Password
const char* SERVER_HOST     = "YOUR_SERVER_IP";       // Backend LAN IP or HTTPS hostname (e.g., 192.168.1.50)
const uint16_t SERVER_PORT  = 3000;                   // 3000 HTTP (lab LAN only), 443 HTTPS (production)
const bool USE_HTTPS        = false;                  // Set true for TLS/HTTPS outside an isolated lab hotspot
const char* HTTPS_FINGERPRINT = "";                   // Server cert SHA-1 fingerprint when USE_HTTPS is true

const char* DEVICE_ID       = "RG-NODE-01";           // Match registered ID in dashboard
const char* DEVICE_TOKEN    = "PASTE_DEVICE_TOKEN_HERE"; // Bearer token shown once when registering in dashboard
const char* SENSOR_TYPE     = "MPU6050";              // "MPU6050" or "MPU6500"
const uint8_t MPU_ADDR      = 0;                      // 0 = auto-detect 0x68 then 0x69
const bool ALLOW_WHOAMI_MISMATCH = false;             // Set true only for clone ICs

const int PIN_SDA           = 4;                      // NodeMCU D2 (GPIO 4)
const int PIN_SCL           = 5;                      // NodeMCU D1 (GPIO 5)

const uint16_t SAMPLE_MS    = 10;                     // 10ms = 100 Hz sampling rate
const uint16_t REPORT_MS    = 1000;                   // 1000ms = 1 window per second
const uint32_t HEARTBEAT_MS = 15000;                  // 15s heartbeat interval
const uint16_t HTTP_TIMEOUT_MS = 2000;                // 2.0s HTTP socket timeout
const uint8_t  MAX_RETRIES  = 2;                      // Up to 2 retries on transport fail
// =============================================================================

const char* FW_VERSION = "1.0.0";

// MPU6050/MPU6500 Register Map
const uint8_t REG_WHO_AM_I = 0x75;
const uint8_t REG_PWR_MGMT = 0x6B;
const uint8_t REG_CONFIG   = 0x1A;
const uint8_t REG_GYRO_CFG = 0x1B;
const uint8_t REG_ACCEL_CF = 0x1C;
const uint8_t REG_ACCEL_X  = 0x3B;

// Full scale ±2g sensitivity: 16,384 LSB/g
const float ACCEL_LSB_PER_G = 16384.0f;

// Communication clients
WiFiClient plainClient;
WiFiClientSecure secureClient;

// Sensor & runtime state
uint8_t mpuAddress = 0;
bool sensorOk = false;
uint8_t readFailStreak = 0;
uint32_t sequenceNo = 1;

// Running statistical accumulators for 1-second window
double accSumX = 0, accSumY = 0, accSumZ = 0;
double accSumSqX = 0, accSumSqY = 0, accSumSqZ = 0;
float maxPeakX = 0, maxPeakY = 0, maxPeakZ = 0;
uint32_t windowSampleCount = 0;

// Timing trackers
uint32_t lastSampleTime = 0;
uint32_t lastReportTime = 0;
uint32_t lastHeartbeatTime = 0;
uint32_t lastWifiAttemptTime = 0;
uint32_t lastSensorInitTime = 0;
uint32_t packetsSentOk = 0;
uint32_t packetsFailed = 0;

// Low-level I2C Write
bool i2cWriteRegister(uint8_t reg, uint8_t val) {
  Wire.beginTransmission(mpuAddress);
  Wire.write(reg);
  Wire.write(val);
  return (Wire.endTransmission() == 0);
}

// Low-level I2C Read
bool i2cReadBytes(uint8_t reg, uint8_t* buffer, uint8_t length) {
  Wire.beginTransmission(mpuAddress);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom(mpuAddress, length) != length) return false;
  for (uint8_t i = 0; i < length; i++) {
    buffer[i] = Wire.read();
  }
  return true;
}

// Sensor Initialization & Identity Check
bool initSensor() {
  mpuAddress = 0;
  const uint8_t candidateAddresses[2] = {0x68, 0x69};

  for (uint8_t i = 0; i < 2; i++) {
    uint8_t a = MPU_ADDR ? MPU_ADDR : candidateAddresses[i];
    Wire.beginTransmission(a);
    if (Wire.endTransmission() == 0) {
      mpuAddress = a;
      break;
    }
    if (MPU_ADDR) break;
  }

  if (!mpuAddress) {
    Serial.println(F("[Sensor] ERROR: No response at 0x68 or 0x69. Check VCC, GND, SDA=D2, SCL=D1."));
    return false;
  }

  uint8_t whoAmI = 0;
  if (!i2cReadBytes(REG_WHO_AM_I, &whoAmI, 1)) {
    Serial.println(F("[Sensor] ERROR: Failed to read WHO_AM_I register."));
    return false;
  }

  uint8_t expectedWho = (strcmp(SENSOR_TYPE, "MPU6500") == 0) ? 0x70 : 0x68;
  Serial.printf("[Sensor] Detected at 0x%02X, WHO_AM_I=0x%02X (expected 0x%02X for %s)\n",
                mpuAddress, whoAmI, expectedWho, SENSOR_TYPE);

  if (whoAmI != expectedWho && !ALLOW_WHOAMI_MISMATCH) {
    Serial.println(F("[Sensor] Identity mismatch! Check SENSOR_TYPE configuration."));
    return false;
  }

  // Wake up sensor: clear SLEEP bit in PWR_MGMT_1 (0x6B)
  if (!i2cWriteRegister(REG_PWR_MGMT, 0x00)) return false;
  delay(50);

  // Configure Digital Low Pass Filter (DLPF ~44 Hz)
  i2cWriteRegister(REG_CONFIG, 0x03);

  // Set Accelerometer to ±2g range (16384 LSB/g)
  i2cWriteRegister(REG_ACCEL_CF, 0x00);

  // Reset statistical accumulators
  accSumX = accSumY = accSumZ = 0;
  accSumSqX = accSumSqY = accSumSqZ = 0;
  maxPeakX = maxPeakY = maxPeakZ = 0;
  windowSampleCount = 0;
  readFailStreak = 0;

  Serial.println(F("[Sensor] MPU accelerometer initialized and armed successfully."));
  return true;
}

// Read One Acceleration Sample at 100 Hz
void sampleOnce() {
  uint8_t buf[6];
  if (!i2cReadBytes(REG_ACCEL_X, buf, 6)) {
    if (++readFailStreak >= 50 && sensorOk) {
      sensorOk = false;
      Serial.println(F("[Sensor] WARNING: Read timeout streak exceeded. Marking sensor offline."));
    }
    return;
  }
  readFailStreak = 0;

  int16_t rawX = (int16_t)((buf[0] << 8) | buf[1]);
  int16_t rawY = (int16_t)((buf[2] << 8) | buf[3]);
  int16_t rawZ = (int16_t)((buf[4] << 8) | buf[5]);

  float fx = rawX / ACCEL_LSB_PER_G;
  float fy = rawY / ACCEL_LSB_PER_G;
  float fz = rawZ / ACCEL_LSB_PER_G;

  accSumX += fx;
  accSumSqX += ((double)fx * fx);

  accSumY += fy;
  accSumSqY += ((double)fy * fy);

  accSumZ += fz;
  accSumSqZ += ((double)fz * fz);

  float absX = fabsf(fx);
  float absY = fabsf(fy);
  float absZ = fabsf(fz);

  if (absX > maxPeakX) maxPeakX = absX;
  if (absY > maxPeakY) maxPeakY = absY;
  if (absZ > maxPeakZ) maxPeakZ = absZ;

  windowSampleCount++;
}

// Perform Single HTTP POST
int postHttpPayload(const char* endpointPath, const char* jsonBody) {
  HTTPClient http;
  String fullUrl = String(USE_HTTPS ? "https://" : "http://") + SERVER_HOST + ":" + SERVER_PORT + endpointPath;

  bool beginOk = false;
  if (USE_HTTPS) {
    secureClient.setFingerprint(HTTPS_FINGERPRINT);
    secureClient.setBufferSizes(1024, 512);
    beginOk = http.begin(secureClient, fullUrl);
  } else {
    beginOk = http.begin(plainClient, fullUrl);
  }

  if (!beginOk) return -100;

  http.setTimeout(HTTP_TIMEOUT_MS);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("Authorization", String("Bearer ") + DEVICE_TOKEN);

  int httpCode = http.POST((uint8_t*)jsonBody, strlen(jsonBody));
  http.end();
  return httpCode;
}

// Send Payload with Bounded Retry
int sendWithRetry(const char* endpointPath, const char* jsonBody) {
  int code = -1;
  for (uint8_t attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    if (WiFi.status() != WL_CONNECTED) return -2;
    code = postHttpPayload(endpointPath, jsonBody);
    if (code == 200) return code;
    // Do not retry 400, 401, or 403 (bad payload, wrong token, or unapproved device)
    if (code == 400 || code == 401 || code == 403) return code;
    delay(150 * (attempt + 1));
  }
  return code;
}

// Explain HTTP Errors via Serial
void logHttpDiagnostics(int code) {
  if (code == 401) {
    Serial.println(F("  -> [HTTP 401 Unauthorized] Check DEVICE_TOKEN or DEVICE_ID in dashboard."));
  } else if (code == 403) {
    Serial.println(F("  -> [HTTP 403 Forbidden] Device is PENDING. Click 'Approve' in Device Management dashboard."));
  } else if (code == 400) {
    Serial.println(F("  -> [HTTP 400 Bad Request] Server schema validation failed. Check parameters."));
  } else if (code < 0) {
    Serial.printf("  -> [Transport Error %d] Check SERVER_HOST (%s:%d), Wi-Fi router, or Windows Firewall.\n",
                  code, SERVER_HOST, SERVER_PORT);
  }
}

// Compute Window Statistics & Transmit Telemetry Packet
void sendTelemetryWindow() {
  if (windowSampleCount < 10) return;

  double n = (double)windowSampleCount;

  // Mean acceleration (captures static gravity component for baseline subtraction)
  double meanX = accSumX / n;
  double meanY = accSumY / n;
  double meanZ = accSumZ / n;

  // AC Vibration Variance: E[X²] - (E[X])²
  double varX = (accSumSqX / n) - (meanX * meanX);
  double varY = (accSumSqY / n) - (meanY * meanY);
  double varZ = (accSumSqZ / n) - (meanZ * meanZ);

  // Dynamic standard deviation vibration RMS (g RMS, 0.0000g baseline)
  float rmsX = (varX > 0.0) ? (float)sqrt(varX) : 0.0f;
  float rmsY = (varY > 0.0) ? (float)sqrt(varY) : 0.0f;
  float rmsZ = (varZ > 0.0) ? (float)sqrt(varZ) : 0.0f;
  float combinedRms = (float)sqrt(rmsX * rmsX + rmsY * rmsY + rmsZ * rmsZ);

  char payload[512];
  snprintf(payload, sizeof(payload),
    "{\"deviceId\":\"%s\","
    "\"sensorType\":\"%s\","
    "\"sequenceNo\":%lu,"
    "\"rmsXG\":%.4f,"
    "\"rmsYG\":%.4f,"
    "\"rmsZG\":%.4f,"
    "\"combinedRmsG\":%.4f,"
    "\"vibrationRms\":%.4f,"
    "\"peakXG\":%.4f,"
    "\"peakYG\":%.4f,"
    "\"peakZG\":%.4f,"
    "\"sampleRateHz\":%u,"
    "\"sampleCount\":%u,"
    "\"firmwareVersion\":\"%s\","
    "\"sensorStatus\":\"%s\","
    "\"source\":\"real\"}",
    DEVICE_ID,
    SENSOR_TYPE,
    sequenceNo,
    rmsX,
    rmsY,
    rmsZ,
    combinedRms,
    combinedRms,
    maxPeakX,
    maxPeakY,
    maxPeakZ,
    (unsigned)(1000 / SAMPLE_MS),
    (unsigned)windowSampleCount,
    FW_VERSION,
    sensorOk ? "ok" : "error"
  );

  // Reset accumulators for next window
  accSumX = accSumY = accSumZ = 0;
  accSumSqX = accSumSqY = accSumSqZ = 0;
  maxPeakX = maxPeakY = maxPeakZ = 0;
  windowSampleCount = 0;

  int httpCode = sendWithRetry("/api/v1/readings", payload);
  if (httpCode == 200) {
    packetsSentOk++;
    sequenceNo++;
    Serial.printf("[Telemetry] #%lu sent OK -> RMS: %.4fg (X:%.4f Y:%.4f Z:%.4f) | Peak: %.4fg\n",
                  sequenceNo - 1, combinedRms, rmsX, rmsY, rmsZ, maxPeakZ);
  } else {
    packetsFailed++;
    Serial.printf("[Telemetry] FAILED (code %d, sent=%lu fail=%lu)\n", httpCode, packetsSentOk, packetsFailed);
    logHttpDiagnostics(httpCode);
  }
}

// Transmit Periodic Heartbeat Packet
void sendHeartbeat() {
  char payload[256];
  snprintf(payload, sizeof(payload),
    "{\"deviceId\":\"%s\","
    "\"sensorType\":\"%s\","
    "\"sensorOk\":%s,"
    "\"firmwareVersion\":\"%s\","
    "\"uptimeS\":%lu,"
    "\"rssi\":%d}",
    DEVICE_ID,
    SENSOR_TYPE,
    sensorOk ? "true" : "false",
    FW_VERSION,
    millis() / 1000UL,
    WiFi.RSSI()
  );

  int httpCode = sendWithRetry("/api/v1/heartbeat", payload);
  Serial.printf("[Heartbeat] code %d, sensor=%s, RSSI=%d dBm\n", httpCode, sensorOk ? "OK" : "ERROR", WiFi.RSSI());
  if (httpCode != 200) logHttpDiagnostics(httpCode);
}

// Maintain Persistent Wi-Fi Connection
void checkWifiConnection(uint32_t now) {
  if (WiFi.status() == WL_CONNECTED || (now - lastWifiAttemptTime < 10000)) return;
  lastWifiAttemptTime = now;
  Serial.println(F("[Wi-Fi] Reconnecting to station..."));
  WiFi.disconnect();
  WiFi.begin(WIFI_SSID, WIFI_PASS);
}

// Arduino Setup
void setup() {
  Serial.begin(115200);
  delay(300);

  Serial.println(F("\n========================================================"));
  Serial.printf("  RailGuard Physical NodeMCU Ingestion Node (FW %s)\n", FW_VERSION);
  Serial.printf("  Device ID: %s | Sensor: %s\n", DEVICE_ID, SENSOR_TYPE);
  Serial.println(F("========================================================"));

  // Initialize I2C bus at 400 kHz fast mode
  Wire.begin(PIN_SDA, PIN_SCL);
  Wire.setClock(400000);

  // Initialize Wi-Fi
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASS);

  Serial.printf("[Wi-Fi] Connecting to '%s' (2.4 GHz)...", WIFI_SSID);
  uint32_t connectStart = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - connectStart < 15000) {
    delay(300);
    Serial.print('.');
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.printf("\n[Wi-Fi] Connected! Local Node IP: %s | RSSI: %d dBm\n",
                  WiFi.localIP().toString().c_str(), WiFi.RSSI());
  } else {
    Serial.println(F("\n[Wi-Fi] Connection pending. Node will continue background retry."));
  }

  sensorOk = initSensor();
  lastSensorInitTime = millis();
}

// Arduino Main Loop
void loop() {
  uint32_t now = millis();

  // 1. Maintain Wi-Fi link
  checkWifiConnection(now);

  // 2. Re-attempt sensor initialization if disconnected
  if (!sensorOk && (now - lastSensorInitTime > 10000)) {
    lastSensorInitTime = now;
    sensorOk = initSensor();
  }

  // 3. Acquire high-frequency 100 Hz sample
  if (sensorOk && (now - lastSampleTime >= SAMPLE_MS)) {
    lastSampleTime = now;
    sampleOnce();
  }

  // 4. Send 1-second telemetry summary window
  if (now - lastReportTime >= REPORT_MS) {
    lastReportTime = now;
    if (sensorOk && windowSampleCount > 0 && WiFi.status() == WL_CONNECTED) {
      sendTelemetryWindow();
    }
  }

  // 5. Send periodic heartbeat
  if (lastHeartbeatTime == 0 || (now - lastHeartbeatTime >= HEARTBEAT_MS)) {
    lastHeartbeatTime = now ? now : 1;
    if (WiFi.status() == WL_CONNECTED) {
      sendHeartbeat();
    }
  }

  yield();
}
