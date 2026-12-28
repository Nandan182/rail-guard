/**
 * RailGuard ESP8266 Hardware Telemetry Simulator
 * -----------------------------------------------
 * Simulates an authentic ESP8266 NodeMCU + MPU6050 transmitting
 * 100 Hz vibration telemetry to the RailGuard backend API over Wi-Fi.
 *
 * Usage:
 *   node test-esp8266-simulator.js
 */

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';
const ADMIN_KEY = process.env.ADMIN_KEY || '';
const DEVICE_ID = process.env.DEVICE_ID || 'RG-ESP-001';

if (!ADMIN_KEY || ADMIN_KEY.length < 16) {
  console.error('ERROR: Set ADMIN_KEY env var (matching server .env, 16+ chars) before running the simulator.');
  console.error('Example (PowerShell): $env:ADMIN_KEY="your-key"; node test-esp8266-simulator.js');
  process.exit(1);
}

async function run() {
  console.log('====================================================');
  console.log('  RailGuard ESP8266 Telemetry Transmission Test');
  console.log('====================================================\n');

  // 1. Verify health
  try {
    const health = await fetch(BASE_URL + '/api/v1/health').then(r => r.json());
    console.log('[1/4] Backend health verified: OK (Server time:', new Date(health.serverTime).toLocaleTimeString(), ')');
  } catch (err) {
    console.error('ERROR: RailGuard backend is not running at', BASE_URL);
    console.error('Please run "node server.js" first.');
    process.exit(1);
  }

  // 2. Ensure device is registered and approved
  console.log('[2/4] Provisioning device', DEVICE_ID, '...');
  let token = null;

  try {
    const regRes = await fetch(BASE_URL + '/api/v1/devices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + ADMIN_KEY },
      body: JSON.stringify({ deviceId: DEVICE_ID, sensorType: 'MPU6050', displayName: 'Physical Track Sensor Node 01' })
    });
    const regData = await regRes.json();
    if (regData.token) {
      token = regData.token;
      console.log('  -> Registered new device token:', token);
    }
  } catch (e) {}

  // Approve device
  await fetch(`${BASE_URL}/api/v1/devices/${DEVICE_ID}/approve`, {
    method: 'POST',
    headers: { 'Authorization': 'Bearer ' + ADMIN_KEY }
  }).catch(() => {});

  // If token wasn't just created, rotate to get an active token
  if (!token) {
    const rot = await fetch(`${BASE_URL}/api/v1/devices/${DEVICE_ID}/rotate-token`, {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + ADMIN_KEY }
    }).then(r => r.json()).catch(() => null);
    token = rot?.token;
  }

  if (!token) {
    console.error('Could not obtain token for', DEVICE_ID);
    process.exit(1);
  }

  // 3. Ensure baseline calibration exists (0.0150g)
  console.log('[3/4] Ensuring baseline calibration exists (0.0150g)...');
  await fetch(`${BASE_URL}/api/v1/devices/${DEVICE_ID}/calibrate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + ADMIN_KEY },
    body: JSON.stringify({ baselineRmsG: 0.0150, windowCount: 30, validWindows: 30, invalidWindows: 0, note: 'Simulator baseline' })
  }).catch(() => {});

  // 4. Send live telemetry stream
  console.log('\n[4/4] Transmitting live ESP8266 telemetry packets to backend...');
  console.log('      Open http://localhost:3001 in your browser and select "Real Hardware" mode!\n');

  let seq = 1;
  let cycle = 0;

  setInterval(async () => {
    cycle++;
    // Simulate baseline vibration with occasional train passage spikes
    let isSpike = (cycle % 7 === 0);
    let isCritical = (cycle % 15 === 0);

    let rmsX = isCritical ? 0.024 : isSpike ? 0.014 : 0.007 + Math.random() * 0.003;
    let rmsY = isCritical ? 0.029 : isSpike ? 0.018 : 0.009 + Math.random() * 0.004;
    let rmsZ = isCritical ? 0.019 : isSpike ? 0.012 : 0.006 + Math.random() * 0.003;
    let combined = Math.sqrt(rmsX * rmsX + rmsY * rmsY + rmsZ * rmsZ);

    const payload = {
      deviceId: DEVICE_ID,
      sensorType: 'MPU6050',
      sequenceNo: seq++,
      rmsXG: parseFloat(rmsX.toFixed(4)),
      rmsYG: parseFloat(rmsY.toFixed(4)),
      rmsZG: parseFloat(rmsZ.toFixed(4)),
      combinedRmsG: parseFloat(combined.toFixed(4)),
      vibrationRms: parseFloat(combined.toFixed(4)),
      peakXG: parseFloat((rmsX * 2.5).toFixed(4)),
      peakYG: parseFloat((rmsY * 2.5).toFixed(4)),
      peakZG: parseFloat((rmsZ * 2.5).toFixed(4)),
      sampleRateHz: 100,
      sampleCount: 100,
      firmwareVersion: '1.0.0',
      sensorStatus: 'ok',
      source: 'real'
    };

    try {
      const res = await fetch(`${BASE_URL}/api/v1/readings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      console.log(`[ESP8266 Packet #${payload.sequenceNo}] Combined RMS: ${payload.combinedRmsG}g | Score: ${data.conditionScore}/100 [${data.conditionStatus}]`);
    } catch (err) {
      console.error('Failed to send packet:', err.message);
    }
  }, 1000);
}

run();
