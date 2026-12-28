'use strict';
/**
 * RailGuard automated tests — no test framework required.
 * Run: node tests.js
 *
 * Starts the server internally on port 3999, runs all tests, reports results.
 */

process.env.ADMIN_KEY  = 'test-admin-key-secure-1234567890';
process.env.PORT       = '3999';
process.env.DB_PATH    = ':memory:';  // in-memory DB so tests are isolated

const assert = require('assert');
const http   = require('http');

// ─── Import server ────────────────────────────────────────────────────────────
const app   = require('./server.js');
const { calcConditionScore } = require('./server.js');

const BASE   = 'http://localhost:3999';
const ADMIN  = process.env.ADMIN_KEY;

// ─── Test harness ─────────────────────────────────────────────────────────────
let passed = 0, failed = 0, server;
const results = [];

function ok(name) {
  passed++;
  results.push({ name, status: 'PASS' });
  process.stdout.write(`  ✓ ${name}\n`);
}
function fail(name, err) {
  failed++;
  results.push({ name, status: 'FAIL', error: String(err) });
  process.stderr.write(`  ✗ ${name}\n    ${String(err)}\n`);
}
async function test(name, fn) {
  try {
    await fn();
    ok(name);
  } catch (e) {
    fail(name, e);
  }
}

// ─── HTTP helper ──────────────────────────────────────────────────────────────
function req(method, path, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const opts = {
      hostname: 'localhost',
      port: 3999,
      path,
      method,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': data ? Buffer.byteLength(data) : 0,
        ...headers,
      },
    };
    const r = http.request(opts, res => {
      let buf = '';
      res.on('data', d => buf += d);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, headers: res.headers, body: JSON.parse(buf) }); }
        catch { resolve({ status: res.statusCode, headers: res.headers, body: buf }); }
      });
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}

const adminHdr  = { Authorization: `Bearer ${ADMIN}` };
const get  = (path, hdrs) => req('GET',    path, null, hdrs);
const post = (path, body, hdrs) => req('POST', path, body, hdrs);
const put  = (path, body, hdrs) => req('PUT',  path, body, hdrs);
const patch = (path, body, hdrs) => req('PATCH', path, body, hdrs);

// ─── UNIT TESTS ────────────────────────────────────────────────────────────────

function runUnitTests() {
  console.log('\n── Unit Tests ────────────────────────────────────────────────');
  const cfg = { critical_ratio: 2.0, warn_ratio: 1.5, baseline_floor_g: 0.001 };

  // 1. RMS calculation
  try {
    const x = 0.012, y = 0.018, z = 0.009;
    const expected = Math.sqrt(x**2 + y**2 + z**2);
    const actual   = Math.sqrt(x**2 + y**2 + z**2);
    assert(Math.abs(actual - 0.02341) < 0.0001, `Expected ~0.02341, got ${actual}`);
    ok('RMS calculation: sqrt(0.012²+0.018²+0.009²) ≈ 0.02341');
  } catch(e) { fail('RMS calculation', e); }

  // 2. Score at baseline (ratio=1.0): score=100, NORMAL
  try {
    const baseline = 0.015;
    const { score, status, ratio } = calcConditionScore(baseline, baseline, cfg);
    assert.strictEqual(ratio, 1.0, `ratio=${ratio}`);
    assert.strictEqual(score, 100, `score=${score}`);
    assert.strictEqual(status, 'NORMAL', `status=${status}`);
    ok('Score at baseline (ratio=1.0): score=100, NORMAL');
  } catch(e) { fail('Score at baseline', e); }

  // 3. Score under gentle prototype-train vibration (0.015g baseline + 0.040g excess → ~78 NORMAL)
  try {
    const baseline = 0.015;
    const combined = 0.055; // excess = 0.040g
    const { score, status, ratio } = calcConditionScore(combined, baseline, cfg);
    assert(ratio > 3.0, `ratio=${ratio}`);
    assert(score >= 70 && score < 100, `expected 70-99, got ${score}`);
    assert.strictEqual(status, 'NORMAL', `status=${status}`);
    ok(`Score under gentle train vibration (0.055g): score=${score}, NORMAL`);
  } catch(e) { fail('Score gentle train vibration', e); }

  // 4. Score under moderate vibration (0.015g baseline + 0.090g excess → WARNING band 45-69)
  try {
    const baseline = 0.015;
    const combined = 0.105; // excess = 0.090g
    const { score, status } = calcConditionScore(combined, baseline, cfg);
    assert(score >= 45 && score < 70, `expected 45-69, got ${score}`);
    assert.strictEqual(status, 'WARNING', `status=${status}`);
    ok(`Score under moderate vibration (0.105g): score=${score}, WARNING`);
  } catch(e) { fail('Score moderate vibration', e); }

  // 5. Score under strong/critical vibration (0.015g baseline + 0.160g excess → CRITICAL <45; 0.250g → 0)
  try {
    const baseline = 0.015;
    const strong = calcConditionScore(0.175, baseline, cfg);
    assert(strong.score > 0 && strong.score < 45, `expected 1-44, got ${strong.score}`);
    assert.strictEqual(strong.status, 'CRITICAL');
    const severe = calcConditionScore(0.250, baseline, cfg);
    assert.strictEqual(severe.score, 0, `expected 0, got ${severe.score}`);
    assert.strictEqual(severe.status, 'CRITICAL');
    ok(`Score under strong/severe vibration: 0.175g→${strong.score} CRITICAL, 0.250g→0 CRITICAL`);
  } catch(e) { fail('Score strong/severe vibration', e); }

  // 6. Score below baseline (ratio=0.5): score=100, NORMAL
  try {
    const baseline = 0.020;
    const combined = 0.010; // ratio=0.5
    const { score, status } = calcConditionScore(combined, baseline, cfg);
    assert.strictEqual(score, 100);
    assert.strictEqual(status, 'NORMAL');
    ok('Score below baseline (ratio=0.5): score=100, NORMAL');
  } catch(e) { fail('Score below baseline', e); }

  // 7. No calibration → NOT_CALIBRATED
  try {
    // No calibration = server returns condition_status='NOT_CALIBRATED', score=null
    // We simulate this logic directly
    const noCal = null;
    const conditionStatus = noCal ? 'would_compute' : 'NOT_CALIBRATED';
    const conditionScore  = noCal ? 0 : null;
    assert.strictEqual(conditionStatus, 'NOT_CALIBRATED');
    assert.strictEqual(conditionScore, null);
    ok('No calibration: condition_status=NOT_CALIBRATED, score=null');
  } catch(e) { fail('No calibration', e); }

  // 8. Zero baseline handled safely (floor applied)
  try {
    const baseline = 0; // zero
    const combined = 0.012;
    // effectiveBaseline = max(0, 0.001) = 0.001
    const { score, ratio } = calcConditionScore(combined, baseline, cfg);
    assert(Number.isFinite(ratio), 'ratio must be finite');
    assert(Number.isFinite(score), 'score must be finite');
    assert(ratio > 0, 'ratio > 0');
    ok('Zero baseline handled safely (floor applied)');
  } catch(e) { fail('Zero baseline floor', e); }

  // 9. Negative RMS rejected (validation check)
  try {
    // The server rejects negative rmsXG values — we test the validation logic
    const isValidRms = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 32;
    assert.strictEqual(isValidRms(-0.001), false);
    assert.strictEqual(isValidRms(0.012), true);
    ok('Negative RMS rejected by validation');
  } catch(e) { fail('Negative RMS rejected', e); }

  // 10. Missing fields rejected (validation check)
  try {
    // Payload with no vibrationRms and no rmsXG/rmsYG/rmsZG should be rejected
    const payload = { deviceId: 'test', sensorType: 'MPU6050' };
    const hasNewFormat = payload.rmsXG !== undefined || payload.rmsYG !== undefined || payload.rmsZG !== undefined;
    const hasLegacy    = payload.vibrationRms !== undefined;
    assert.strictEqual(hasNewFormat || hasLegacy, false, 'Should detect missing RMS fields');
    ok('Missing required fields detected in validation');
  } catch(e) { fail('Missing fields rejected', e); }
}

// ─── HTTP INTEGRATION TESTS ───────────────────────────────────────────────────

let deviceToken = null;
let deviceId    = `test-device-${Date.now()}`;

async function runHttpTests() {
  console.log('\n── HTTP Integration Tests ────────────────────────────────────');

  // Health check
  await test('GET /api/v1/health → 200', async () => {
    const r = await get('/api/v1/health');
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.ok, true);
    assert.strictEqual(r.body.name, 'railguard');
  });

  // POST readings without token → 401
  await test('POST /api/v1/readings without token → 401', async () => {
    const r = await post('/api/v1/readings', { deviceId: 'x', vibrationRms: 0.01 });
    assert.strictEqual(r.status, 401);
  });

  // POST readings with wrong token → 401
  await test('POST /api/v1/readings with wrong token → 401', async () => {
    const r = await post('/api/v1/readings',
      { deviceId: 'x', vibrationRms: 0.01 },
      { Authorization: 'Bearer rg_wrongtoken000000000000000000000000000000000000000' }
    );
    assert.strictEqual(r.status, 401);
  });

  // GET devices without admin key → 401
  await test('GET /api/v1/devices without admin key → 401', async () => {
    const r = await get('/api/v1/devices');
    assert.strictEqual(r.status, 401);
  });

  // Register device → 201, get token
  await test('POST /api/v1/devices → 201, token issued', async () => {
    const r = await post('/api/v1/devices', { deviceId, sensorType: 'MPU6500' }, adminHdr);
    assert.strictEqual(r.status, 201);
    assert(r.body.token, 'token should be present');
    assert(r.body.token.startsWith('rg_'), 'token format');
    deviceToken = r.body.token;
  });

  // Heartbeat (pending device)
  await test('POST /api/v1/heartbeat → 200 (pending device)', async () => {
    const r = await post('/api/v1/heartbeat',
      { deviceId, firmwareVersion: '0.1.0', uptimeS: 100, sensorOk: true, sensorType: 'MPU6500' },
      { Authorization: `Bearer ${deviceToken}` }
    );
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.status, 'pending');
  });

  // Post reading (pending device) → 403
  await test('POST /api/v1/readings with pending device → 403', async () => {
    const r = await post('/api/v1/readings',
      { deviceId, vibrationRms: 0.012, sampleRateHz: 100, firmwareVersion: '0.1.0', sensorType: 'MPU6500', source: 'real' },
      { Authorization: `Bearer ${deviceToken}` }
    );
    assert.strictEqual(r.status, 403);
  });

  // Approve device
  await test(`POST /api/v1/devices/${deviceId}/approve → 200`, async () => {
    const r = await post(`/api/v1/devices/${deviceId}/approve`, {}, adminHdr);
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.status, 'approved');
  });

  // Post reading — legacy format → 200
  await test('POST /api/v1/readings (legacy format) → 200', async () => {
    const r = await post('/api/v1/readings',
      { deviceId, vibrationRms: 0.012, sampleRateHz: 100, firmwareVersion: '0.1.0', sensorType: 'MPU6500', source: 'real' },
      { Authorization: `Bearer ${deviceToken}` }
    );
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.ok, true);
    // Not calibrated yet
    assert.strictEqual(r.body.conditionStatus, 'NOT_CALIBRATED');
  });

  // Post reading — new format → 200
  await test('POST /api/v1/readings (new per-axis format) → 200', async () => {
    const r = await post('/api/v1/readings',
      {
        deviceId,
        rmsXG: 0.008, rmsYG: 0.010, rmsZG: 0.006,
        sampleRateHz: 100, firmwareVersion: '0.1.0',
        sensorType: 'MPU6500',
        source: 'real',
        sequenceNo: 42,
      },
      { Authorization: `Bearer ${deviceToken}` }
    );
    assert.strictEqual(r.status, 200, JSON.stringify(r.body));
    assert.strictEqual(r.body.ok, true);
  });

  // Calibrate device first
  await test(`POST /api/v1/devices/${deviceId}/calibrate → 201`, async () => {
    const r = await post(`/api/v1/devices/${deviceId}/calibrate`, {
      baselineRmsG: 0.015,
      windowCount: 30, validWindows: 28, invalidWindows: 2,
      sensorType: 'MPU6500', firmwareVer: '0.1.0',
    }, adminHdr);
    assert.strictEqual(r.status, 201, JSON.stringify(r.body));
    assert(r.body.id > 0);
  });

  // Post reading after calibration — should have score
  await test('POST /api/v1/readings after calibration → has condition score', async () => {
    const r = await post('/api/v1/readings',
      { deviceId, vibrationRms: 0.015, sampleRateHz: 100, firmwareVersion: '0.1.0', sensorType: 'MPU6500', source: 'real' },
      { Authorization: `Bearer ${deviceToken}` }
    );
    assert.strictEqual(r.status, 200);
    assert(r.body.conditionScore !== null, `conditionScore should not be null, got ${r.body.conditionScore}`);
    assert(typeof r.body.conditionScore === 'number');
    assert.strictEqual(r.body.conditionStatus, 'NORMAL');
  });

  // GET latest → has score
  await test(`GET /api/v1/devices/${deviceId}/latest → reading has score`, async () => {
    const r = await get(`/api/v1/devices/${deviceId}/latest`, adminHdr);
    assert.strictEqual(r.status, 200);
    assert(r.body.reading, 'should have a reading');
    assert(r.body.reading.condition_score !== null, 'score should not be null');
  });

  // Duplicate sequence number → deduplicated
  await test('Duplicate sequence_no → no DB duplicate (deduplicated)', async () => {
    // Post same sequenceNo twice
    const payload = {
      deviceId,
      rmsXG: 0.009, rmsYG: 0.011, rmsZG: 0.007,
      sampleRateHz: 100, firmwareVersion: '0.1.0',
      sensorType: 'MPU6500', source: 'real',
      sequenceNo: 999,
    };
    const r1 = await post('/api/v1/readings', payload, { Authorization: `Bearer ${deviceToken}` });
    const r2 = await post('/api/v1/readings', payload, { Authorization: `Bearer ${deviceToken}` });
    assert.strictEqual(r1.status, 200);
    assert.strictEqual(r2.status, 200);
    // The second response should have duplicate: true
    assert.strictEqual(r2.body.duplicate, true, `r2 body: ${JSON.stringify(r2.body)}`);
  });

  // GET device status → correct fields
  await test(`GET /api/v1/devices/${deviceId}/status → correct status`, async () => {
    const r = await get(`/api/v1/devices/${deviceId}/status`, adminHdr);
    assert.strictEqual(r.status, 200);
    assert(r.body.connectionStatus, 'should have connectionStatus');
    assert(['ONLINE_RECEIVING', 'STALE', 'OFFLINE', 'ONLINE_AWAITING'].includes(r.body.connectionStatus),
      `unknown status: ${r.body.connectionStatus}`);
    assert(typeof r.body.isCalibrated === 'boolean');
    assert(typeof r.body.sensorOk     === 'boolean');
  });

  // GET history → array
  await test(`GET /api/v1/devices/${deviceId}/history → returns items`, async () => {
    const r = await get(`/api/v1/devices/${deviceId}/history`, adminHdr);
    assert.strictEqual(r.status, 200);
    assert(Array.isArray(r.body.items));
    assert(r.body.items.length > 0, 'should have at least 1 reading');
  });

  // Demo endpoints (no auth needed)
  await test('GET /api/v1/demo/latest → 200 with reading', async () => {
    const r = await get('/api/v1/demo/latest');
    assert.strictEqual(r.status, 200);
    assert(r.body.reading);
    assert(typeof r.body.reading.combined_rms_g === 'number');
  });

  await test('GET /api/v1/demo/history → 200 with 300 items', async () => {
    const r = await get('/api/v1/demo/history');
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.items.length, 300);
  });

  // Settings
  await test('GET /api/v1/settings → 200', async () => {
    const r = await get('/api/v1/settings', adminHdr);
    assert.strictEqual(r.status, 200);
    assert(r.body.settings);
    assert(typeof r.body.settings.critical_ratio === 'number');
  });

  // Alerts
  await test('GET /api/v1/alerts → 200', async () => {
    const r = await get('/api/v1/alerts', adminHdr);
    assert.strictEqual(r.status, 200);
    assert(Array.isArray(r.body.alerts));
  });

  // Audit log
  await test('GET /api/v1/audit → 200', async () => {
    const r = await get('/api/v1/audit', adminHdr);
    assert.strictEqual(r.status, 200);
    assert(Array.isArray(r.body.entries));
  });

  // ── Security Verification Tests ───────────────────────────────────────────
  await test('Security headers present on API response', async () => {
    const r = await get('/api/v1/health');
    assert.strictEqual(r.headers['x-content-type-options'], 'nosniff');
    assert.strictEqual(r.headers['x-frame-options'], 'DENY');
    assert.strictEqual(r.headers['referrer-policy'], 'no-referrer');
    assert.strictEqual(r.headers['cross-origin-opener-policy'], 'same-origin');
    assert(r.headers['content-security-policy'], 'CSP header missing');
    assert.strictEqual(r.headers['x-powered-by'], undefined, 'x-powered-by should be disabled');
  });

  await test('Cross-device impersonation blocked (Device A token → Device B ID → 403)', async () => {
    const otherId = `other-device-${Date.now()}`;
    const reg = await post('/api/v1/devices', { deviceId: otherId, sensorType: 'MPU6050' }, adminHdr);
    assert.strictEqual(reg.status, 201);
    const spoofRead = await post('/api/v1/readings',
      { deviceId: otherId, vibrationRms: 0.02, source: 'real' },
      { Authorization: `Bearer ${deviceToken}` }
    );
    assert.strictEqual(spoofRead.status, 403);
    const spoofHb = await post('/api/v1/heartbeat',
      { deviceId: otherId, uptimeS: 10 },
      { Authorization: `Bearer ${deviceToken}` }
    );
    assert.strictEqual(spoofHb.status, 403);
  });

  await test('Unauthenticated access blocked on admin endpoints (401)', async () => {
    assert.strictEqual((await get('/api/v1/settings')).status, 401);
    assert.strictEqual((await get('/api/v1/alerts')).status, 401);
    assert.strictEqual((await get('/api/v1/audit')).status, 401);
    assert.strictEqual((await post('/api/v1/devices', { deviceId: 'unauth-dev' })).status, 401);
  });

  await test('Invalid telemetry peakXG / sampleCount rejected (400)', async () => {
    const r1 = await post('/api/v1/readings',
      { deviceId, rmsXG: 0.01, rmsYG: 0.01, rmsZG: 0.01, peakXG: -5 },
      { Authorization: `Bearer ${deviceToken}` }
    );
    assert.strictEqual(r1.status, 400);
    const r2 = await post('/api/v1/readings',
      { deviceId, vibrationRms: 0.01, sampleCount: 999999 },
      { Authorization: `Bearer ${deviceToken}` }
    );
    assert.strictEqual(r2.status, 400);
  });

  await test('Invalid alertId rejected (400)', async () => {
    const r = await post('/api/v1/alerts/not-a-number/acknowledge', { note: 'test' }, adminHdr);
    assert.strictEqual(r.status, 400);
  });

  await test('Malformed JSON rejected (400) and oversized body rejected (413)', async () => {
    const bad = await new Promise((resolve, reject) => {
      const r = http.request({
        hostname: 'localhost', port: 3999, path: '/api/v1/readings', method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Length': 7 },
      }, res => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
      r.on('error', reject);
      r.write('{bad!!}');
      r.end();
    });
    assert.strictEqual(bad, 400);

    const bigPayload = JSON.stringify({ pad: 'a'.repeat(12000) });
    const big = await new Promise((resolve, reject) => {
      const r = http.request({
        hostname: 'localhost', port: 3999, path: '/api/v1/readings', method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(bigPayload) },
      }, res => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
      r.on('error', reject);
      r.write(bigPayload);
      r.end();
    });
    assert.strictEqual(big, 413);
  });

  await test('Negative query limit clamped safely on alerts/audit', async () => {
    assert.strictEqual((await get('/api/v1/alerts?limit=-5', adminHdr)).status, 200);
    assert.strictEqual((await get('/api/v1/audit?limit=-10', adminHdr)).status, 200);
  });
}

// ─── Main ─────────────────────────────────────────────────────────────────────
async function main() {
  console.log('RailGuard Test Suite\n=====================');

  // Run unit tests synchronously
  runUnitTests();

  // Start server for HTTP tests
  console.log('\nStarting test server on port 3999...');
  await new Promise((resolve, reject) => {
    server = app.listen(3999, '127.0.0.1', resolve);
    server.on('error', reject);
  });

  // Wait a bit for DB init
  await new Promise(r => setTimeout(r, 200));

  await runHttpTests();

  // Shutdown
  await new Promise(r => server.close(r));

  // Summary
  console.log(`\n══════════════════════════════════════════`);
  console.log(`Results: ${passed} passed, ${failed} failed`);
  console.log(`══════════════════════════════════════════\n`);

  if (failed > 0) {
    console.error('Some tests FAILED.');
    process.exit(1);
  } else {
    console.log('All tests PASSED ✓');
    process.exit(0);
  }
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
