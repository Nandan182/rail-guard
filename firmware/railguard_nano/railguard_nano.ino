/*
  =============================================================================
  RailGuard — Arduino Nano: MPU6050 + OLED Screen (Non-Freezing I2C)
  =============================================================================
  This code fixes the classic Arduino I2C freeze caused by MPU6050 and OLED
  sharing pins A4 and A5 simultaneously.

  Fixes applied:
  1. Single 6-byte burst read for MPU6050 (drastically reduces bus collisions).
  2. I2C hardware bus timeout enabled (prevents Wire.endTransmission infinite lockup).
  3. OLED update throttled so it doesn't flood the bus every 100ms.
  4. 400 kHz fast I2C bus speed.
  =============================================================================
*/

#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <SoftwareSerial.h>
#include <math.h>

#define MPU_ADDR            0x68
#define OLED_ADDR           0x3C

#define SCREEN_WIDTH        128
#define SCREEN_HEIGHT       64
#define OLED_RESET          -1

#define VIBRATION_THRESHOLD 0.06f
#define ALERT_DURATION      2500UL   // Alert stays visible for 2.5s

Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, OLED_RESET);

// SoftwareSerial(RX, TX): Nano D2 receives, Nano D3 sends to ESP8266
SoftwareSerial espSerial(2, 3);

float baseX = 0, baseY = 0, baseZ = 0;
unsigned long vibrationUntil = 0;
bool calibrated = false;

// Timing & state trackers
bool lastAlertState = false;
unsigned long lastDisplayTime = 0;
#define DISPLAY_REFRESH_MS  250      // Smooth 4 FPS display refresh (prevents bus lockup)

// Low-level I2C Write with safety check
bool writeRegister(byte reg, byte value) {
  Wire.beginTransmission(MPU_ADDR);
  Wire.write(reg);
  Wire.write(value);
  return (Wire.endTransmission() == 0);
}

// Read all 6 acceleration bytes in ONE burst (much faster and avoids I2C bus freeze)
bool readAcceleration(float &x, float &y, float &z) {
  Wire.beginTransmission(MPU_ADDR);
  Wire.write(0x3B);
  if (Wire.endTransmission(false) != 0) return false;

  if (Wire.requestFrom((uint8_t)MPU_ADDR, (uint8_t)6) != 6) return false;

  int16_t rx = (Wire.read() << 8) | Wire.read();
  int16_t ry = (Wire.read() << 8) | Wire.read();
  int16_t rz = (Wire.read() << 8) | Wire.read();

  x = rx / 16384.0f;
  y = ry / 16384.0f;
  z = rz / 16384.0f;
  return true;
}

// =============================================================================
// OLED DISPLAY FUNCTIONS
// =============================================================================
void showBootMessage(const char* line1, const char* line2) {
  display.clearDisplay();
  display.setTextColor(SSD1306_WHITE);

  display.setTextSize(1);
  display.setCursor(6, 2);
  display.print(F("RAILWAY TRACK HEALTH"));
  display.drawLine(0, 13, 127, 13, SSD1306_WHITE);

  display.setTextSize(1);
  display.setCursor(15, 24);
  display.println(line1);

  display.setTextSize(2);
  display.setCursor(12, 40);
  display.println(line2);

  display.display();
}

void updateTrackDisplay(bool isAlert, float vibLevel) {
  display.clearDisplay();
  display.setTextColor(SSD1306_WHITE);

  // 1. Top Header: Always visible
  display.setTextSize(1);
  display.setCursor(6, 2);
  display.print(F("RAILWAY TRACK HEALTH"));
  display.drawLine(0, 12, 127, 12, SSD1306_WHITE);

  // 2. Center: Status
  if (isAlert) {
    display.setTextSize(2);
    display.setCursor(10, 18);
    display.print(F("VIBRATION"));
    display.setCursor(12, 35);
    display.print(F("DETECTED!"));
  } else {
    display.setTextSize(1);
    display.setCursor(14, 20);
    display.print(F("TRACK STATUS:"));

    display.setTextSize(2);
    display.setCursor(26, 33);
    display.print(F("NORMAL"));
  }

  // 3. Bottom: Real-Time Vibration Level
  display.drawLine(0, 51, 127, 51, SSD1306_WHITE);
  display.setTextSize(1);
  display.setCursor(8, 54);
  display.print(F("Live Vib: "));
  display.print(vibLevel, 4);
  display.print(F("g"));

  display.display();
}

// =============================================================================
// SETUP & CALIBRATION
// =============================================================================
void setup() {
  Serial.begin(115200);   // Laptop USB Serial Monitor
  espSerial.begin(9600);  // Serial link to ESP8266

  Wire.begin();
  Wire.setClock(400000);  // 400 kHz fast I2C mode

  // Enable Arduino I2C anti-hang timeout (auto-resets bus if it ever stalls)
#if defined(WIRE_HAS_TIMEOUT)
  Wire.setWireTimeout(25000, true);
#endif

  delay(150);

  // Initialize OLED (Check 0x3C, fallback to 0x3D)
  if (!display.begin(SSD1306_SWITCHCAPVCC, OLED_ADDR)) {
    display.begin(SSD1306_SWITCHCAPVCC, 0x3D);
  }

  showBootMessage("SYSTEM STARTUP", "MONITOR");
  delay(1000);

  // Initialize MPU6050
  writeRegister(0x6B, 0x00); // Wake up MPU6050
  writeRegister(0x1C, 0x00); // +/- 2g range
  delay(100);

  showBootMessage("CALIBRATING ZERO", "KEEP STILL");

  float sumX = 0, sumY = 0, sumZ = 0;
  int validCount = 0;

  for (int i = 0; i < 50; i++) {
    float x, y, z;
    if (readAcceleration(x, y, z)) {
      sumX += x;
      sumY += y;
      sumZ += z;
      validCount++;
    }
    delay(20);
  }

  if (validCount > 0) {
    baseX = sumX / (float)validCount;
    baseY = sumY / (float)validCount;
    baseZ = sumZ / (float)validCount;
    calibrated = true;
  }

  showBootMessage("CALIBRATION OK", "READY!");
  delay(800);
}

// =============================================================================
// MAIN LOOP
// =============================================================================
void loop() {
  if (!calibrated) {
    showBootMessage("SENSOR ERROR", "RETRYING");
    delay(500);
    return;
  }

  float ax, ay, az;
  if (!readAcceleration(ax, ay, az)) {
    // If I2C missed one read, continue to next loop instead of freezing
    delay(20);
    return;
  }

  float dx = ax - baseX;
  float dy = ay - baseY;
  float dz = az - baseZ;

  float change = sqrt(dx * dx + dy * dy + dz * dz);

  // Check vibration threshold
  if (change > VIBRATION_THRESHOLD) {
    vibrationUntil = millis() + ALERT_DURATION;
  }

  bool alertActive = ((long)(vibrationUntil - millis()) > 0);

  // Smart OLED Update:
  // Updates IMMEDIATELY when alert status changes (NORMAL <-> DETECTED),
  // and smoothly refreshes every 250ms (avoids flooding the I2C bus)
  unsigned long now = millis();
  if (alertActive != lastAlertState || (now - lastDisplayTime >= DISPLAY_REFRESH_MS)) {
    lastAlertState = alertActive;
    lastDisplayTime = now;
    updateTrackDisplay(alertActive, change);
  }

  // 1. Output to Laptop USB Serial Monitor
  Serial.print(F("VIBRATION,"));
  Serial.print(change, 4);
  Serial.print(F(","));
  Serial.println(alertActive ? F("DETECTED") : F("NORMAL"));

  // 2. Stream to ESP8266 (Pin D3 -> ESP8266 Pin D5)
  espSerial.print(F("VIBRATION,"));
  espSerial.print(change, 4);
  espSerial.print(F(","));
  espSerial.println(alertActive ? F("DETECTED") : F("NORMAL"));

  delay(25); // Fast ~35 Hz real-time sampling rate
}
