/*
  =============================================================================
  RailGuard — ESP8266 NodeMCU Wi-Fi & Buzzer Bridge
  =============================================================================
  This code runs on your ESP8266 NodeMCU.
  It receives MPU6050 vibration measurements from the Arduino Nano over Pin D5,
  sounds the hardware buzzer on Pin D7 when a fault occurs, and streams real-time
  telemetry over Wi-Fi to your RailGuard website!

  Hardware Connections:
  -----------------------------------------------------------------------------
  Arduino Nano:
    Nano Pin D3 (TX) -> NodeMCU Pin D5 (RX)
    Nano Pin D2 (RX) -> NodeMCU Pin D6 (TX) [Optional]
    Nano GND         -> NodeMCU GND (COMMON GROUND IS MANDATORY!)

  Buzzer:
    Buzzer (+)       -> NodeMCU Pin D7
    Buzzer (-)       -> NodeMCU GND
  =============================================================================
*/

#include <ESP8266WiFi.h>
#include <ESP8266HTTPClient.h>
#include <WiFiClient.h>
#include <SoftwareSerial.h>
#include <Ticker.h>
#include <math.h>

// =============================================================================
// 1. HARDWARE PINS & THRESHOLDS
// =============================================================================
#define BUZZER_PIN              D7     // Buzzer (+) to D7, Buzzer (-) to GND
#define NANO_RX_PIN             D5     // Connect to Arduino Nano Pin D3 (TX)
#define NANO_TX_PIN             D6     // Connect to Arduino Nano Pin D2 (RX)

#define CRITICAL_VIB_FLOOR      0.18f  // Instant buzzer alarm threshold
#define ALARM_SCORE_THRESHOLD   50

#define TELEMETRY_INTERVAL_MS   150    // High-speed 150ms real-time transmission (6.6 Hz)
#define WIFI_RETRY_INTERVAL_MS  5000

SoftwareSerial nanoSerial(NANO_RX_PIN, NANO_TX_PIN);
Ticker buzzerTicker;

// =============================================================================
// 2. WI-FI & SERVER SETTINGS
// =============================================================================
// NOTE: Never commit real Wi-Fi passwords, private IPs, or device tokens to Git.
// Copy this file to `railguard_nano_esp_bridge.local.ino` (gitignored) before filling in values.
// Use HTTPS (TLS) for any deployment outside an isolated local demo hotspot.
const char* WIFI_SSID    = "YOUR_WIFI_SSID";
const char* WIFI_PASS    = "YOUR_WIFI_PASSWORD";
const char* SERVER_URL   = "http://YOUR_SERVER_IP:3000/api/v1/readings"; // Backend LAN IP or HTTPS URL
const char* DEVICE_ID    = "RG-NODE-01";
const char* DEVICE_TOKEN = "PASTE_DEVICE_TOKEN_HERE";

// =============================================================================
// 3. STATE VARIABLES
// =============================================================================
struct TelemetryData {
  float vibRms = 0.0f;
  float rmsX   = 0.0f;
  float rmsY   = 0.0f;
  float rmsZ   = 0.0f;
  bool isReady = false;
} latestData;

bool isAlarmActive = false;
unsigned long lastSendTime = 0;
unsigned long lastWiFiCheck = 0;

volatile bool buzzerPinState = false;
char serialBuffer[128];
uint8_t serialIdx = 0;

// =============================================================================
// 4. HARDWARE-TIMED BUZZER ALARM SYSTEM (ISR-Safe)
// =============================================================================
void IRAM_ATTR toggleBuzzerISR() {
  buzzerPinState = !buzzerPinState;
  digitalWrite(BUZZER_PIN, buzzerPinState ? HIGH : LOW);
}

void setAlarmState(bool activate) {
  if (activate == isAlarmActive) return; 
  isAlarmActive = activate;

  if (isAlarmActive) {
    buzzerTicker.attach_ms(150, toggleBuzzerISR);
    Serial.println(F(" -> [CRITICAL ALERT] VIBRATION DETECTED - BUZZER ON!"));
  } else {
    buzzerTicker.detach();
    buzzerPinState = false;
    digitalWrite(BUZZER_PIN, LOW);
    Serial.println(F(" -> [STATUS NORMAL] BUZZER OFF"));
  }
}

void testBuzzerOnStartup() {
  for (int i = 0; i < 2; i++) {
    digitalWrite(BUZZER_PIN, HIGH);
    delay(80);
    digitalWrite(BUZZER_PIN, LOW);
    delay(80);
  }
}

// =============================================================================
// 5. WI-FI CONNECTION
// =============================================================================
void connectWiFi() {
  WiFi.persistent(false);
  WiFi.disconnect(true);
  delay(100);

  WiFi.mode(WIFI_STA);
  WiFi.setSleepMode(WIFI_NONE_SLEEP);
  WiFi.setOutputPower(20.5);

  Serial.printf("\n[Wi-Fi] Connecting to \"%s\"...", WIFI_SSID);
  WiFi.begin(WIFI_SSID, WIFI_PASS);

  int retries = 0;
  while (WiFi.status() != WL_CONNECTED && retries < 25) {
    delay(400);
    Serial.print('.');
    retries++;
  }
  Serial.println();

  if (WiFi.status() == WL_CONNECTED) {
    Serial.printf(" >>> Wi-Fi CONNECTED! IP: %s <<<\n", WiFi.localIP().toString().c_str());
  } else {
    Serial.printf("[Wi-Fi Error] Failed (Code: %d)\n", WiFi.status());
  }
}

// =============================================================================
// 6. JSON PARSER & TELEMETRY SENDER
// =============================================================================
int parseJsonInt(const char* json, const char* key, int defaultVal) {
  const char* keyPtr = strstr(json, key);
  if (!keyPtr) return defaultVal;
  const char* colonPtr = strchr(keyPtr, ':');
  if (!colonPtr) return defaultVal;
  colonPtr++;
  while (*colonPtr == ' ' || *colonPtr == '\t' || *colonPtr == '"') colonPtr++;
  if ((*colonPtr >= '0' && *colonPtr <= '9') || *colonPtr == '-') {
    return atoi(colonPtr);
  }
  return defaultVal;
}

void sendToWebsite(const TelemetryData& data) {
  if (WiFi.status() != WL_CONNECTED) {
    unsigned long now = millis();
    if (now - lastWiFiCheck >= WIFI_RETRY_INTERVAL_MS) {
      lastWiFiCheck = now;
      WiFi.reconnect();
    }
    return;
  }

  WiFiClient client;
  HTTPClient http;
  http.setTimeout(400); // Fast 400ms timeout prevents Wi-Fi lag
  http.setReuse(false);

  if (http.begin(client, SERVER_URL)) {
    char authHeader[80];
    snprintf(authHeader, sizeof(authHeader), "Bearer %s", DEVICE_TOKEN);

    http.addHeader(F("Content-Type"), F("application/json"));
    http.addHeader(F("Authorization"), authHeader);
    http.addHeader(F("Connection"), F("close"));

    char payload[240];
    snprintf(payload, sizeof(payload),
             "{\"deviceId\":\"%s\",\"vibrationRms\":%.4f,\"rmsXG\":%.4f,\"rmsYG\":%.4f,\"rmsZG\":%.4f,\"sensorType\":\"MPU6050\",\"source\":\"real\"}",
             DEVICE_ID, data.vibRms, data.rmsX, data.rmsY, data.rmsZ);

    int httpCode = http.POST((uint8_t*)payload, strlen(payload));

    if (httpCode >= 200 && httpCode < 300) {
      String response = http.getString();
      const char* respCStr = response.c_str();

      int score = parseJsonInt(respCStr, "\"conditionScore\"", 100);
      bool isCriticalText = (strstr(respCStr, "\"CRITICAL\"") != nullptr);

      Serial.printf(">>> [HTTP %d] Vib: %.4f g | Health: %d/100\n", 
                    httpCode, data.vibRms, score);

      bool isDanger = ((score < ALARM_SCORE_THRESHOLD || isCriticalText) && 
                       (data.vibRms >= CRITICAL_VIB_FLOOR));

      if (isDanger) {
        setAlarmState(true);
      } else if (data.vibRms < CRITICAL_VIB_FLOOR) {
        setAlarmState(false);
      }
    } else {
      Serial.printf(">>> [HTTP ERROR] Code: %d\n", httpCode);
    }
    http.end();
    client.stop();
  }
}

// =============================================================================
// 7. NANO SERIAL PARSER (Reads "VIBRATION,0.0152,NORMAL")
// =============================================================================
void parseNanoLine(char* line) {
  if (strlen(line) == 0) return;

  // Expected format: "VIBRATION,0.0152,NORMAL"
  char* commaPtr = strchr(line, ',');
  float rawVib = 0.0f;
  bool isAlertText = (strstr(line, "DETECTED") != nullptr);

  if (commaPtr != nullptr) {
    rawVib = atof(commaPtr + 1);
  } else {
    rawVib = atof(line);
  }

  Serial.printf("[Nano -> ESP8266] Vibration: %.4f g (%s)\n", 
                rawVib, isAlertText ? "ALERT" : "NORMAL");

  // Instant local hardware buzzer trigger (< 2ms)
  bool isAlert = (rawVib >= CRITICAL_VIB_FLOOR || isAlertText);
  setAlarmState(isAlert);

  latestData.vibRms = rawVib;
  float axisComp = rawVib * 0.5774f;
  latestData.rmsX = axisComp;
  latestData.rmsY = axisComp;
  latestData.rmsZ = axisComp;
  latestData.isReady = true;

  // Immediate transmission on vibration spikes (zero waiting delay)
  unsigned long now = millis();
  if (isAlert && (now - lastSendTime >= 100)) {
    lastSendTime = now;
    latestData.isReady = false;
    sendToWebsite(latestData);
  }
}

void readNanoSerialNonBlocking() {
  while (nanoSerial.available() > 0) {
    char c = nanoSerial.read();
    if (c == '\n' || c == '\r') {
      if (serialIdx > 0) {
        serialBuffer[serialIdx] = '\0';
        parseNanoLine(serialBuffer);
        serialIdx = 0;
      }
    } else if (serialIdx < sizeof(serialBuffer) - 1) {
      serialBuffer[serialIdx++] = c;
    } else {
      serialIdx = 0;
    }
  }
}

// =============================================================================
// 8. SETUP & MAIN LOOP
// =============================================================================
void setup() {
  Serial.begin(115200);
  nanoSerial.begin(9600);
  nanoSerial.setTimeout(50);

  pinMode(BUZZER_PIN, OUTPUT);
  digitalWrite(BUZZER_PIN, LOW);

  delay(200);
  Serial.println(F("\n=========================================="));
  Serial.println(F(" RailGuard ESP8266 Wi-Fi & Buzzer Bridge  "));
  Serial.println(F(" Waiting for Nano on Pin D5 (RX)...       "));
  Serial.println(F("=========================================="));

  testBuzzerOnStartup();
  connectWiFi();
}

void loop() {
  yield();

  readNanoSerialNonBlocking();

  unsigned long now = millis();
  if (latestData.isReady && (now - lastSendTime >= TELEMETRY_INTERVAL_MS)) {
    lastSendTime = now;
    latestData.isReady = false;
    sendToWebsite(latestData);
  }
}
