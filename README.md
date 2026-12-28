# RailGuard — IoT Railway Track Vibration Monitoring System

> **Full-Stack Embedded IoT Telemetry Platform**  
> **MPU6050 Accelerometer → Arduino Nano (Local Sensing + OLED) → ESP8266 NodeMCU (Wi-Fi + Hardware Alarm) → Express + SQLite API → Next.js Real-Time Dashboard**

RailGuard is an educational **wayside railway track condition monitoring** prototype. A trackside accelerometer detects wheel impacts and abnormal vibration in real time, triggers an immediate local hardware alarm (OLED alert + buzzer) with sub-second response, and streams authenticated telemetry over Wi-Fi to a web dashboard that computes a continuous **0–100 Track Health Score**.

<p align="center">
  <img src="docs/media/01-dashboard.jpg" alt="RailGuard Track Dashboard showing real-time health score, vibration KPIs, and live graph" width="100%" />
  <br />
  <sub><b>Track Dashboard</b> — Real Hardware vs. Demo Simulation toggle, Track Health Score bar, and rolling vibration chart.</sub>
</p>

---

## Screenshots & Hardware Prototype

| Live 3-Axis Vibration Monitor | Physical Breadboard Prototype |
| :---: | :---: |
| <img src="docs/media/02-live-monitor.jpg" alt="Live 3-axis vibration waveform with hover tooltip" width="100%" /> | <img src="docs/media/03-hardware-prototype.jpg" alt="RailGuard hardware prototype with Arduino Nano, ESP8266 NodeMCU, MPU6050, and buzzer" width="100%" /> |
| <sub>Real-time X/Y/Z axis breakdown (sway, direction, vertical impact) with interactive tooltip diagnostics.</sub> | <sub>Powered dual-MCU setup: Arduino Nano (left), ESP8266 NodeMCU ESP-12E (center), MPU6050 sensor (bottom right), and active buzzer (right).</sub> |

| Device Provisioning & Wiring Guide | Stationary Zero Baseline Calibration |
| :---: | :---: |
| <img src="docs/media/04-device-management.jpg" alt="Track Sensor Nodes registration, fleet table, and ESP8266 configuration guide" width="100%" /> | <img src="docs/media/05-calibration.jpg" alt="Track Sensor Zero Calibration wizard and median baseline algorithm" width="100%" /> |
| <sub>Register nodes, issue one-time Bearer tokens, approve/deny access, and copy placeholder firmware config.</sub> | <sub>Guided 30-window stationary calibration using outlier-resistant median baseline computation.</sub> |

<p align="center">
  <img src="docs/media/06-settings-scoring.jpg" alt="System settings, educational safety disclaimer, and Track Health Score calculation card" width="90%" />
  <br />
  <sub><b>Thresholds, Scoring & Safety Scope</b> — Configurable parameters, transparent scoring walkthrough, and explicit educational prototype disclaimer.</sub>
</p>

---

## How It Works (End-to-End Architecture)

```text
  [Railway Track / Sleeper]
             │  vibrations (±2g, 3-axis)
             ▼
  ┌─────────────────────────────────────────┐
  │  MPU6050 Accelerometer (I2C @ 0x68)     │
  └───────────────────┬─────────────────────┘
                      │ A4 (SDA) / A5 (SCL), 400 kHz I2C
                      ▼
  ┌─────────────────────────────────────────┐      ┌──────────────────────────┐
  │  Arduino Nano (Real-Time Sensor Node)   │─────▶│  0.96" SSD1306 OLED      │
  │  - Auto-calibrates resting zero floor   │      │  Shows NORMAL /          │
  │  - 6-byte burst read + I2C timeout      │      │  VIBRATION DETECTED!     │
  └───────────────────┬─────────────────────┘      └──────────────────────────┘
                      │ UART 9600 baud (Nano D3 TX → ESP D5 RX)
                      ▼
  ┌─────────────────────────────────────────┐      ┌──────────────────────────┐
  │  ESP8266 NodeMCU (Wi-Fi & Alarm Bridge) │─────▶│  Active Buzzer (Pin D7)  │
  │  - Instant ISR-timed buzzer alert       │      │  Rings on severe spikes  │
  │  - Streams JSON over HTTP/HTTPS POST    │      └──────────────────────────┘
  └───────────────────┬─────────────────────┘
                      │ Authorization: Bearer <DEVICE_TOKEN>
                      ▼
  ┌─────────────────────────────────────────┐
  │  RailGuard Backend (Node.js + Express)  │
  │  - SHA-256 hashed device tokens         │
  │  - Strict input validation & rate limit │
  │  - Parameterized SQLite (WAL mode)      │
  │  - Smooth 0–100 Track Health scoring    │
  └───────────────────┬─────────────────────┘
                      │ REST API (proxied via Next.js /api/*)
                      ▼
  ┌─────────────────────────────────────────┐
  │  Next.js 16 Dashboard (React 19 + TS)   │
  │  - Real Hardware vs Demo Mode toggle    │
  │  - 5 Hz rolling waveform (Recharts)     │
  │  - Animated Track Health Score bar      │
  │  - Devices, Calibration, Alerts, Audit  │
  └─────────────────────────────────────────┘
```

### Why Two Microcontrollers (Arduino Nano + ESP8266)?
- The **Arduino Nano** dedicates itself to deterministic MPU6050 I2C sampling and driving the local OLED screen without being interrupted by Wi-Fi stack latency.
- The **ESP8266 NodeMCU** handles 2.4 GHz Wi-Fi networking, JSON HTTP POST telemetry, and an ISR-safe hardware buzzer alarm.
- This separation prevents network stalls from freezing sensor reads or delaying local trackside alerts.

---

## Hardware & Firmware Files (Sanitized Templates)

> **Security Note:** All committed firmware files use **placeholders only** (`YOUR_WIFI_SSID`, `YOUR_WIFI_PASSWORD`, `YOUR_SERVER_IP`, `PASTE_DEVICE_TOKEN_HERE`). Copy any `.ino` file to a `*.local.ino` copy (already gitignored) before inserting real credentials on your machine.

| File | Role |
| :--- | :--- |
| [`firmware/railguard_esp8266/railguard_nano_esp_bridge.ino`](firmware/railguard_esp8266/railguard_nano_esp_bridge.ino) | **Primary dual-MCU ESP8266 firmware** — receives `VIBRATION,<g>,<STATUS>` from Nano on `D5`, triggers buzzer on `D7`, posts authenticated telemetry to `/api/v1/readings`. |
| [`firmware/railguard_esp8266/railguard_esp8266.ino`](firmware/railguard_esp8266/railguard_esp8266.ino) | **Standalone ESP8266 firmware (no Nano)** — reads MPU6050/MPU6500 directly at 100 Hz over I2C (`D1`/`D2`), removes DC gravity offset, computes 3-axis dynamic RMS, sends sequence-numbered packets + heartbeats. Optional TLS/HTTPS mode built in. |
| [`firmware/railguard_nano/railguard_nano.ino`](firmware/railguard_nano/railguard_nano.ino) | **Arduino Nano + MPU6050 + OLED firmware** — 6-byte I2C burst reads, `Wire.setWireTimeout()` anti-freeze guard, throttled 4 FPS OLED refresh (`A4`/`A5`), streams serial frames on `D3`. |
| [`firmware/railguard_nano/railguard_nano_no_oled.ino`](firmware/railguard_nano/railguard_nano_no_oled.ino) | **Arduino Nano minimal firmware (MPU6050 only)** — lightweight sensor-to-ESP serial node without display libraries. |

### Pinout — Dual-MCU Setup (Nano + MPU6050 + OLED + ESP8266 + Buzzer)

| From | Pin | To | Pin |
| :--- | :--- | :--- | :--- |
| MPU6050 | `VCC` / `GND` | Arduino Nano | `5V` / `GND` |
| MPU6050 | `SDA` / `SCL` | Arduino Nano | `A4` / `A5` |
| 0.96" OLED (I2C) | `VCC` / `GND` | Arduino Nano | `5V` / `GND` |
| 0.96" OLED (I2C) | `SDA` / `SCL` | Arduino Nano | `A4` / `A5` |
| Arduino Nano | `D3 (TX)` | ESP8266 NodeMCU | `D5 (RX)` |
| Arduino Nano | `GND` | ESP8266 NodeMCU | `GND` *(common ground required)* |
| Active Buzzer | `(+)` / `(-)` | ESP8266 NodeMCU | `D7` / `GND` |

### Pinout — Standalone ESP8266 Setup (`railguard_esp8266.ino`)

| MPU6050 / MPU6500 | ESP8266 NodeMCU |
| :--- | :--- |
| `VCC` | `3V3` *(verify module regulator)* |
| `GND` / `AD0` | `GND` *(I2C address `0x68`)* |
| `SCL` | `D1 (GPIO 5)` |
| `SDA` | `D2 (GPIO 4)` |

### Real-World Deployment Notes
- **Placement:** Fixed wayside mounting on a track sleeper / near rail joints (or inside an automated inspection car for route-wide scans).
- **Prototype wireless range:** ~30–50 m indoors over 2.4 GHz Wi-Fi (line-of-sight up to ~100 m). Real 1 km deployments replace Wi-Fi with **LoRaWAN / NB-IoT** using **5–10 nodes/km** on straight sections and **15–20 nodes/km** on bridges, curves, and crossings.

---

## Signal Processing & Track Health Score

1. **Baseline Tare Calibration:** At startup (and via the Calibration page), the node measures resting ambient noise so table hum and motor floor are separated from real rail vibration.
2. **Combined 3-Axis RMS:** `combined_rms_g = sqrt(rms_x_g² + rms_y_g² + rms_z_g²)`
3. **Smooth Prototype Health Score (0–100):** Designed specifically for small scale-model trains so scores glide smoothly across the full 0–100 range instead of snapping between 100 and 0:
   - Excess above baseline (`effectiveBaseline` clamped to `0.005g – 0.040g`, full scale `0.22g` excess):  
     `score = round(100 × max(0, 1 − excess / 0.22)^1.25)`
   - Asymmetric smoothing in the backend drops quickly (`α = 0.75`) on impacts and recovers smoothly (`α = 0.20`) so engineers and reviewers can clearly read events:
     - **70–100:** `NORMAL` (Green)
     - **45–69:** `WARNING` (Amber)
     - **0–44:** `CRITICAL` (Red)
4. **Strict Real vs. Demo Separation:** Demo simulation data is generated by isolated `/api/v1/demo/*` endpoints and never written to the real telemetry table.

---

## Security Controls

RailGuard treats hardware ingestion and dashboard administration as separate trust boundaries:

- **Device Authentication & Ownership Binding:** Devices register via admin API and receive a one-time 192-bit random Bearer token (`rg_...`). Only the **SHA-256 hash** is stored in SQLite. On every `POST /api/v1/readings` and `/api/v1/heartbeat`, the server verifies that `req.body.deviceId` matches the token's owning device (returns `403` on impersonation) and that the device is `approved` (`pending`/`denied` devices are rejected with `403`).
- **Timing-Safe Admin Auth:** Admin endpoints verify `ADMIN_KEY` using SHA-256 + `crypto.timingSafeEqual`. No admin key is hardcoded in frontend code or committed files — operators enter it once per browser tab (stored only in `sessionStorage` and cleared on sign-out or tab close).
- **Parameterized SQL & Output Escaping:** All SQLite queries use bound parameters (`?`). React escapes all dynamic content by default, and the legacy `public/index.html` escapes dynamic fields before DOM insertion.
- **Strict Server Validation:** Validates numeric ranges, finite checks, string lengths, enum values, integer IDs, peak/RMS bounds, sample counts, and JSON body size (`10kb` max). Whitelists fields written to `audit_log`.
- **Rate Limiting & Security Headers:** Per-tier rate limits (`pubRateLimit`, `devRateLimit`, `admRateLimit`, `badAuthLimit`), `x-powered-by` disabled, CORS disabled by default (same-origin unless explicit `CORS_ORIGIN` allowlist is configured), `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, and HSTS on HTTPS/production.
- **Zero Secrets in Git:** `.env`, `*.db`, `*.local.ino`, and `threat-model/` are gitignored. Automated `gitleaks` scan verifies repository and commit history.

### Known Prototype Limitations (Honest Scope)
- **Local Demo Transport:** Local college demos use HTTP on a private hotspot; set `USE_HTTPS = true` behind a TLS reverse proxy for any non-lab deployment.
- **Hardware Physical Security:** Unencrypted ESP8266 flash and UART lines are vulnerable to physical tampering; signed OTA firmware updates are not yet implemented.
- **Educational Disclaimer:** A single accelerometer prototype cannot independently certify railway infrastructure safety or localize rail cracks.

---

## Tech Stack

- **Embedded Firmware:** C++ / Arduino (`ESP8266WiFi`, `ESP8266HTTPClient`, `SoftwareSerial`, `Ticker`, `Wire`, `Adafruit_GFX`, `Adafruit_SSD1306`)
- **Backend:** Node.js 24, Express 4, native `node:sqlite` (WAL mode), `express-rate-limit`, `cors`, `dotenv`
- **Frontend:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Recharts, Lucide icons
- **Security Tooling:** Grim Prompter quick IoT/edge threat model (kept local & gitignored), `gitleaks`, `npm audit`

---

## Quick Start

### 1. Prerequisites
- Node.js **22+** (uses built-in `node:sqlite`; tested on Node `v24.20.0`)
- Arduino IDE *(only if flashing physical hardware)*

### 2. Configure Environment
```bash
cp .env.example .env
# Edit .env and set a strong random ADMIN_KEY (16+ characters). Never commit .env.
```

### 3. Install Dependencies & Run Tests
```bash
npm install
npm test

cd frontend
npm install
npm run build
cd ..
```

### 4. Start Backend & Dashboard
- **Windows (1-click):** Double-click `start-railguard.bat`
- **Manual:**
  ```bash
  # Terminal 1 — Backend API (http://localhost:3000)
  node server.js

  # Terminal 2 — Next.js Dashboard (http://localhost:3001)
  npm run frontend:start
  ```
Open `http://localhost:3001`, use **Demo Mode** immediately (no key required), or click to authenticate with your `.env` `ADMIN_KEY` for **Real Hardware Mode**.

### 5. Optional Hardware Simulator
```powershell
$env:ADMIN_KEY = "<your-admin-key-from-.env>"
node test-esp8266-simulator.js
```

### 6. Flash ESP8266 / Arduino Nano
1. Open the dashboard → **Devices** → register `RG-NODE-01` → copy the one-time `DEVICE_TOKEN` → click **Approve**.
2. Copy the firmware sketch to a `*.local.ino` file (gitignored).
3. Fill in `WIFI_SSID`, `WIFI_PASS`, `SERVER_URL` (your machine's LAN IP or HTTPS domain), and `DEVICE_TOKEN`, then upload.

---

## API Summary

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Public | Server liveness & clock check |
| `GET` | `/api/v1/demo/latest` · `/history` | Public | Isolated simulated telemetry |
| `POST` | `/api/v1/readings` | Device Token | Ingest 3-axis RMS or legacy vibration reading |
| `POST` | `/api/v1/heartbeat` | Device Token | Report uptime, firmware, RSSI, sensor state |
| `GET/POST` | `/api/v1/devices` | Admin Key | List or register sensor node (issues one-time token) |
| `POST` | `/api/v1/devices/:id/approve` · `/deny` · `/rotate` | Admin Key | Approve, deny, or rotate a node's token |
| `POST` | `/api/v1/devices/:id/calibrate` | Admin Key | Save active resting vibration baseline |
| `GET` | `/api/v1/devices/:id/latest` · `/history` · `/status` | Admin Key | Query real telemetry and freshness state |
| `GET/POST` | `/api/v1/alerts` · `/:id/acknowledge` | Admin Key | List and acknowledge threshold alerts |
| `GET/PUT` | `/api/v1/settings` | Admin Key | Read or update validated thresholds |
| `GET` | `/api/v1/audit` | Admin Key | View administrative audit trail |

---

## Repository Structure

```text
rail-guard/
├── server.js                      # Express API, auth, validation, health scoring
├── schema.sql                     # SQLite WAL schema
├── tests.js                       # Automated unit, integration & security tests
├── test-esp8266-simulator.js      # Env-configured telemetry simulator
├── start-railguard.bat            # Windows launcher
├── .env.example                   # Environment variable template (no secrets)
├── public/index.html              # Legacy escaped fallback UI
├── firmware/
│   ├── railguard_esp8266/         # ESP8266 Wi-Fi bridge & standalone sketches
│   └── railguard_nano/            # Arduino Nano MPU6050 (+ optional OLED) sketches
├── frontend/                      # Next.js 16 + React 19 + TypeScript dashboard
├── docs/media/                    # Curated dashboard & hardware prototype images
├── PROJECT_LOG.md                 # Decisions, progress, issues, and pending tasks
└── README.md
```
