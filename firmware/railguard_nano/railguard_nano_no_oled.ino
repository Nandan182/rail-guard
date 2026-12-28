#include <Wire.h>
#include <SoftwareSerial.h>
#include <math.h>

#define MPU_ADDR 0x68

#define VIBRATION_THRESHOLD 0.06
#define ALERT_DURATION 3000UL

// SoftwareSerial(RX, TX): Nano D2 receives, D3 sends to ESP8266
SoftwareSerial espSerial(2, 3);

float baseX = 0, baseY = 0, baseZ = 0;
unsigned long vibrationUntil = 0;
bool calibrated = false;

void writeRegister(byte reg, byte value) {
  Wire.beginTransmission(MPU_ADDR);
  Wire.write(reg);
  Wire.write(value);
  Wire.endTransmission();
}

int16_t read16(byte reg) {
  Wire.beginTransmission(MPU_ADDR);
  Wire.write(reg);

  if (Wire.endTransmission(false) != 0) return 0;
  if (Wire.requestFrom(MPU_ADDR, (byte)2) != 2) return 0;

  byte highByte = Wire.read();
  byte lowByte = Wire.read();

  return (int16_t)((highByte << 8) | lowByte);
}

void readAcceleration(float &x, float &y, float &z) {
  x = read16(0x3B) / 16384.0;
  y = read16(0x3D) / 16384.0;
  z = read16(0x3F) / 16384.0;
}

void setup() {
  Serial.begin(115200);  // USB Serial Monitor to Laptop
  espSerial.begin(9600); // Nano D3 -> ESP8266 D5

  Wire.begin();

  Serial.println(F("=========================================="));
  Serial.println(F(" RAILGUARD — ARDUINO NANO (MPU6050 ONLY)  "));
  Serial.println(F("=========================================="));

  writeRegister(0x6B, 0x00); // Wake MPU6050
  writeRegister(0x1C, 0x00); // Accelerometer +/- 2g
  delay(100);

  Serial.println(F("Calibrating sensor... Keep track still!"));

  float sumX = 0, sumY = 0, sumZ = 0;

  for (int i = 0; i < 100; i++) {
    float x, y, z;
    readAcceleration(x, y, z);

    sumX += x;
    sumY += y;
    sumZ += z;
    delay(20);
  }

  baseX = sumX / 100.0;
  baseY = sumY / 100.0;
  baseZ = sumZ / 100.0;

  calibrated = true;

  Serial.println(F("Calibration Complete. SYSTEM READY!"));
  delay(1000);
}

void loop() {
  if (!calibrated) {
    Serial.println(F("SENSOR ERROR - NOT CALIBRATED"));
    delay(500);
    return;
  }

  float ax, ay, az;
  readAcceleration(ax, ay, az);

  float dx = ax - baseX;
  float dy = ay - baseY;
  float dz = az - baseZ;

  float change = sqrt(dx * dx + dy * dy + dz * dz);

  if (change > VIBRATION_THRESHOLD) {
    vibrationUntil = millis() + ALERT_DURATION;
  }

  bool alertActive = (long)(vibrationUntil - millis()) > 0;

  // Send the same data to the laptop
  Serial.print("VIBRATION,");
  Serial.print(change, 4);
  Serial.print(",");
  Serial.println(alertActive ? "DETECTED" : "NORMAL");

  // Send the same data to ESP8266
  espSerial.print("VIBRATION,");
  espSerial.print(change, 4);
  espSerial.print(",");
  espSerial.println(alertActive ? "DETECTED" : "NORMAL");

  delay(100);
}
