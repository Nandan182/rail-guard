'use strict';
const path   = require('path');
const fs     = require('fs');
const crypto = require('crypto');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const express      = require('express');
const cors         = require('cors');
const { rateLimit } = require('express-rate-limit');
const { DatabaseSync } = require('node:sqlite');

// ─── Environment ─────────────────────────────────────────────────────────────
const {
  PORT       = 3000,
  ADMIN_KEY  = '',
  CORS_ORIGIN = '',
} = process.env;

const rawDbPath = process.env.DB_PATH || 'railguard.db';
const DB_PATH = (rawDbPath === ':memory:' || path.isAbsolute(rawDbPath))
  ? rawDbPath
  : path.join(__dirname, rawDbPath);

if (ADMIN_KEY.length < 16) {
  console.error('ADMIN_KEY must be set in .env (16+ characters). See .env.example');
  process.exit(1);
}

// ─── Database ─────────────────────────────────────────────────────────────────
const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

// Auto-detect and upgrade legacy schema if older tables are present
try {
  const rCols = db.prepare("PRAGMA table_info(readings)").all().map(c => c.name);
  if (rCols.length > 0 && !rCols.includes('sequence_no')) {
    db.exec('DROP TABLE IF EXISTS readings;');
  }
  const cCols = db.prepare("PRAGMA table_info(calibrations)").all().map(c => c.name);
  if (cCols.length > 0 && !cCols.includes('baseline_rms_g')) {
    db.exec('DROP TABLE IF EXISTS calibrations;');
  }
} catch (_) {}

db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));

// ─── Prepared statements cache ────────────────────────────────────────────────
const stmts = {};
function prep(sql) {
  if (!stmts[sql]) stmts[sql] = db.prepare(sql);
  return stmts[sql];
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
const sha    = s  => crypto.createHash('sha256').update(s).digest();
const shaHex = s  => sha(s).toString('hex');
const safeEq = (a, b) => { const ha = sha(a), hb = sha(b); return ha.length === hb.length && crypto.timingSafeEqual(ha, hb); };
const newToken = () => 'rg_' + crypto.randomBytes(24).toString('hex');
const bearer   = req => (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
const isFinNum = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;

const SENSORS = ['MPU6050', 'MPU6500'];

// ─── Config / settings ────────────────────────────────────────────────────────
const CONFIG_DEFAULTS = {
  critical_ratio:   3.5,
  warn_ratio:       2.0,
  baseline_floor_g: 0.010,
  fresh_s:          10,
  stale_s:          30,
  offline_s:        60,
  cooldown_s:       30,
  persist_windows:  3,
  retention_days:   30,
  cal_windows:      30,
};
const CONFIG_RANGES = {
  critical_ratio:   [1.01, 20],
  warn_ratio:       [1.0,  20],
  baseline_floor_g: [0.0001, 1],
  fresh_s:          [1,   3600],
  stale_s:          [2,   3600],
  offline_s:        [5,   86400],
  cooldown_s:       [1,   86400],
  persist_windows:  [1,   100],
  retention_days:   [1,   3650],
  cal_windows:      [5,   1000],
};

function getCfg() {
  const cfg = { ...CONFIG_DEFAULTS };
  for (const row of db.prepare('SELECT key,value FROM app_config').all()) {
    if (row.key in cfg) cfg[row.key] = parseFloat(row.value);
  }
  return cfg;
}

// ─── Condition score algorithm (Tuned for Prototype Model Trains) ─────────────
function calcConditionScore(combined_rms_g, baseline_rms_g, cfg) {
  // Prototype baseline floor: 0.012g
  const effectiveBaseline = Math.min(Math.max(baseline_rms_g || 0.012, 0.005), 0.040);
  const ratio = +(combined_rms_g / effectiveBaseline).toFixed(2);

  // If resting or below baseline noise:
  if (combined_rms_g <= effectiveBaseline) {
    return { score: 100, status: 'NORMAL', ratio };
  }

  // Smooth continuous power curve tuned for prototype toy trains:
  // Excess vibration over baseline (up to 0.22g excess reaches 0% health)
  const excess = combined_rms_g - effectiveBaseline;
  const healthFraction = Math.max(0, 1.0 - (excess / 0.22));
  const score = Math.round(Math.max(0, Math.min(100, 100 * Math.pow(healthFraction, 1.25))));

  let status;
  if (score >= 70) status = 'NORMAL';
  else if (score >= 45) status = 'WARNING';
  else status = 'CRITICAL';

  return { score, status, ratio };
}

// ─── Audit log ────────────────────────────────────────────────────────────────
function audit(action, target, detail) {
  prep('INSERT INTO audit_log(ts,actor,action,target,detail) VALUES(?,?,?,?,?)')
    .run(Date.now(), 'admin', action, target || null, detail ? JSON.stringify(detail) : null);
}

// ─── Events ───────────────────────────────────────────────────────────────────
function event(deviceId, kind, detail) {
  prep('INSERT INTO events(device_id,ts,kind,detail) VALUES(?,?,?,?)')
    .run(deviceId, Date.now(), kind, detail || null);
}

// ─── Alert engine ─────────────────────────────────────────────────────────────
// in-memory state per device
const devState = new Map(); // deviceId -> { persistCount: 0, lastAlert: { key: ts }, online: null }

function getState(deviceId) {
  if (!devState.has(deviceId)) {
    devState.set(deviceId, { persistCount: 0, lastAlert: {}, online: null });
  }
  return devState.get(deviceId);
}

function raiseAlert(deviceId, alertKey, type, severity, message) {
  const cfg = getCfg();
  const state = getState(deviceId);
  const now = Date.now();
  const cooldownMs = cfg.cooldown_s * 1000;
  if (state.lastAlert[alertKey] && now - state.lastAlert[alertKey] < cooldownMs) return;
  state.lastAlert[alertKey] = now;
  prep('INSERT INTO alerts(device_id,ts,type,severity,message) VALUES(?,?,?,?,?)')
    .run(deviceId, now, type, severity, message);
}

function evaluateReading(deviceId, combined_rms_g, conditionStatus) {
  const cfg = getCfg();
  const state = getState(deviceId);

  if (conditionStatus === 'WARNING' || conditionStatus === 'CRITICAL') {
    state.persistCount = (state.persistCount || 0) + 1;
  } else {
    state.persistCount = 0;
  }

  if (state.persistCount >= cfg.persist_windows) {
    if (conditionStatus === 'CRITICAL') {
      raiseAlert(deviceId, 'vibration_critical', 'vibration_critical', 'critical',
        `Critical vibration detected on ${deviceId} (combinedRMS=${combined_rms_g.toFixed(4)}g)`);
    } else if (conditionStatus === 'WARNING') {
      raiseAlert(deviceId, 'vibration_warning', 'vibration_warning', 'warning',
        `Elevated vibration on ${deviceId} (combinedRMS=${combined_rms_g.toFixed(4)}g)`);
    }
  }
}

// Periodic offline checks
setInterval(() => {
  const cfg = getCfg();
  const now = Date.now();
  const offlineMs = cfg.offline_s * 1000;
  const devices = db.prepare("SELECT * FROM devices WHERE status='approved' AND deactivated=0").all();
  for (const d of devices) {
    const lastActivity = Math.max(d.last_seen || 0, d.last_heartbeat || 0);
    if (lastActivity > 0 && now - lastActivity > offlineMs) {
      const state = getState(d.device_id);
      if (state.online !== false) {
        state.online = false;
        event(d.device_id, 'offline', 'no readings');
      }
      raiseAlert(d.device_id, 'device_offline', 'device_offline', 'warning',
        `Device ${d.device_id} appears offline — no data for ${Math.round((now - lastActivity) / 1000)}s`);
    }
  }
}, 5000).unref();

// Periodic retention cleanup
setInterval(() => {
  const cfg = getCfg();
  const cutoff = Date.now() - cfg.retention_days * 864e5;
  db.prepare('DELETE FROM readings WHERE ts < ?').run(cutoff);
  db.prepare('DELETE FROM events WHERE ts < ?').run(cutoff);
}, 6 * 36e5).unref();

// ─── Express app ──────────────────────────────────────────────────────────────
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '10kb' }));
if (CORS_ORIGIN) {
  const allowedOrigins = CORS_ORIGIN.split(',').map(s => s.trim()).filter(s => s && s !== '*');
  if (allowedOrigins.length > 0) {
    app.use(cors({
      origin: (origin, cb) => {
        if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
        return cb(null, false);
      },
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    }));
  }
}
app.use((req, res, next) => {
  const headers = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'",
  };
  if (process.env.NODE_ENV === 'production' || req.secure) {
    headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
  }
  res.set(headers);
  next();
});

const rl = (limit, extra = {}) => rateLimit({ windowMs: 60000, limit, standardHeaders: true, legacyHeaders: false, ...extra });
const pubRateLimit  = rl(600);
const devRateLimit  = rl(3600); // Up to 60 req/sec for high-speed hardware telemetry
const admRateLimit  = rl(6000); // Up to 100 req/sec for smooth live web polling
const badAuthLimit  = rl(100, { windowMs: 15 * 60000, skipSuccessfulRequests: true, message: { error: 'too many failed attempts' } });

// ─── Auth middleware ──────────────────────────────────────────────────────────
const adminAuth = [admRateLimit, badAuthLimit, (req, res, next) => {
  const key = bearer(req);
  if (!key) return res.status(401).json({ error: 'missing admin key' });
  if (!safeEq(key, ADMIN_KEY)) return res.status(401).json({ error: 'invalid admin key' });
  next();
}];

const deviceAuth = [devRateLimit, badAuthLimit, (req, res, next) => {
  const token = bearer(req);
  if (!token) return res.status(401).json({ error: 'missing device token' });
  const d = db.prepare('SELECT * FROM devices WHERE token_hash=? AND deactivated=0').get(shaHex(token));
  if (!d) return res.status(401).json({ error: 'invalid device token' });
  // The deviceId in the body must match the token's device
  if (!req.body || req.body.deviceId !== d.device_id) {
    return res.status(403).json({ error: 'deviceId does not match token' });
  }
  req.dev = d;
  next();
}];

// ─── Device row → response object ────────────────────────────────────────────
function fmtDevice(d, cfg) {
  cfg = cfg || getCfg();
  const now = Date.now();
  const freshMs = cfg.fresh_s * 1000;
  return {
    deviceId:      d.device_id,
    displayName:   d.display_name || null,
    sensorType:    d.sensor_type,
    status:        d.status,
    deactivated:   !!d.deactivated,
    firmware:      d.firmware || null,
    lastSeen:      d.last_seen || null,
    lastHeartbeat: d.last_heartbeat || null,
    uptimeS:       d.uptime_s || null,
    rssi:          d.rssi !== undefined ? d.rssi : null,
    sampleRateHz:  d.sample_rate_hz || null,
    online:        !!(d.last_seen && now - d.last_seen < freshMs),
    createdAt:     d.created_at,
  };
}

// ─── PUBLIC ───────────────────────────────────────────────────────────────────
app.get('/api/v1/health', pubRateLimit, (req, res) => {
  res.json({ ok: true, name: 'railguard', serverTime: Date.now() });
});

// ─── DEVICE TELEMETRY ENDPOINTS ───────────────────────────────────────────────

function validateReadingPayload(b) {
  const errors = [];
  if (!b || typeof b !== 'object' || Array.isArray(b)) return ['JSON object required'];
  if (!b.deviceId || typeof b.deviceId !== 'string' || b.deviceId.length > 63) errors.push('deviceId (string, max 63 chars)');
  if (b.sensorType !== undefined && !SENSORS.includes(b.sensorType)) errors.push('sensorType (MPU6050|MPU6500)');

  const hasNewFormat = b.rmsXG !== undefined || b.rmsYG !== undefined || b.rmsZG !== undefined;
  const hasLegacy    = b.vibrationRms !== undefined;

  if (!hasNewFormat && !hasLegacy) {
    errors.push('vibrationRms or (rmsXG, rmsYG, rmsZG) required');
  }

  if (hasNewFormat) {
    if (!isFinNum(b.rmsXG, 0, 32)) errors.push('rmsXG (g, 0-32)');
    if (!isFinNum(b.rmsYG, 0, 32)) errors.push('rmsYG (g, 0-32)');
    if (!isFinNum(b.rmsZG, 0, 32)) errors.push('rmsZG (g, 0-32)');
  }
  if (hasLegacy && !hasNewFormat) {
    if (!isFinNum(b.vibrationRms, 0, 32)) errors.push('vibrationRms (g, 0-32)');
  }

  for (const peakKey of ['peakXG', 'peakYG', 'peakZG']) {
    if (b[peakKey] !== undefined && b[peakKey] !== null && !isFinNum(b[peakKey], 0, 64)) {
      errors.push(`${peakKey} (g, 0-64)`);
    }
  }
  if (b.sampleCount !== undefined && b.sampleCount !== null && (!Number.isInteger(b.sampleCount) || b.sampleCount < 1 || b.sampleCount > 10000)) {
    errors.push('sampleCount (integer, 1-10000)');
  }
  if (b.sampleRateHz !== undefined && !isFinNum(b.sampleRateHz, 1, 1000)) {
    errors.push('sampleRateHz (1-1000)');
  }
  if (b.firmwareVersion !== undefined && (typeof b.firmwareVersion !== 'string' || b.firmwareVersion.length > 64)) {
    errors.push('firmwareVersion (string, max 64 chars)');
  }
  if (b.source !== undefined && b.source !== 'real') {
    errors.push("source must be 'real'");
  }
  if (b.deviceTs !== undefined && b.deviceTs !== null) {
    if (typeof b.deviceTs !== 'string' || isNaN(Date.parse(b.deviceTs))) {
      errors.push('deviceTs (ISO 8601 string)');
    }
  }
  // sequence_no is optional, just must be non-negative integer if present
  if (b.sequenceNo !== undefined && b.sequenceNo !== null && (!Number.isInteger(b.sequenceNo) || b.sequenceNo < 0)) {
    errors.push('sequenceNo (non-negative integer)');
  }
  return errors;
}

app.post('/api/v1/readings', deviceAuth, (req, res) => {
  const b = req.body;
  const d = req.dev;

  const errors = validateReadingPayload(b);
  if (errors.length) return res.status(400).json({ error: 'invalid payload', fields: errors });

  if (d.status !== 'approved') {
    return res.status(403).json({
      error: d.status === 'denied' ? 'device access denied' : 'device awaiting approval',
      status: d.status,
    });
  }

  const now = Date.now();
  const hasNewFormat = b.rmsXG !== undefined || b.rmsYG !== undefined || b.rmsZG !== undefined;

  let rms_x_g = null, rms_y_g = null, rms_z_g = null, combined_rms_g;

  if (hasNewFormat) {
    rms_x_g = b.rmsXG;
    rms_y_g = b.rmsYG;
    rms_z_g = b.rmsZG;
    combined_rms_g = Math.sqrt(rms_x_g ** 2 + rms_y_g ** 2 + rms_z_g ** 2);
  } else {
    // Legacy format: vibrationRms is the combined RMS
    combined_rms_g = b.vibrationRms;
  }

  // Sensor status
  const sensor_status = (b.sensorStatus === 'error' || b.sensorOk === false) ? 'error' : 'ok';

  // Get active calibration
  const cal = db.prepare('SELECT * FROM calibrations WHERE device_id=? AND active=1 ORDER BY ts DESC LIMIT 1').get(d.device_id);

  // Calculate condition score
  let vibration_ratio = null, condition_score = null, condition_status = null, calibration_id = null;

  if (sensor_status === 'error') {
    condition_status = 'SENSOR_ERROR';
  } else if (!cal) {
    condition_status = 'NOT_CALIBRATED';
  } else {
    const cfg = getCfg();
    const result = calcConditionScore(combined_rms_g, cal.baseline_rms_g, cfg);
    vibration_ratio  = result.ratio;
    condition_score  = result.score;
    condition_status = result.status;
    calibration_id   = cal.id;

    // Dynamic Smooth Health Score Response:
    // Drops fast (alpha = 0.75) on sudden vibration, recovers smoothly (alpha = 0.20)
    // over 1-1.5 seconds, giving a fluid, wide continuous range from 0 to 100!
    const state = getState(d.device_id);
    if (state.smoothedScore === undefined) state.smoothedScore = 100;

    const isDropping = result.score < state.smoothedScore;
    const alpha = isDropping ? 0.75 : 0.20;
    state.smoothedScore = Math.round(alpha * result.score + (1 - alpha) * state.smoothedScore);
    state.smoothedScore = Math.max(0, Math.min(100, state.smoothedScore));

    condition_score = state.smoothedScore;
    if (condition_score >= 70) condition_status = 'NORMAL';
    else if (condition_score >= 45) condition_status = 'WARNING';
    else condition_status = 'CRITICAL';
  }

  // Deduplicate by sequence_no
  const sequenceNo = Number.isInteger(b.sequenceNo) ? b.sequenceNo : null;

  try {
    prep(`INSERT INTO readings(
            device_id, ts, device_ts, sequence_no, firmware_ver, sensor_type, sample_rate_hz,
            sample_count, rms_x_g, rms_y_g, rms_z_g, combined_rms_g,
            peak_x_g, peak_y_g, peak_z_g,
            sensor_status, vibration_ratio, condition_score, condition_status, calibration_id, source
          ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(
        d.device_id, now,
        b.deviceTs || null,
        sequenceNo,
        b.firmwareVersion || null,
        b.sensorType || d.sensor_type,
        b.sampleRateHz || null,
        b.sampleCount || null,
        rms_x_g, rms_y_g, rms_z_g, combined_rms_g,
        b.peakXG ?? null, b.peakYG ?? null, b.peakZG ?? null,
        sensor_status,
        vibration_ratio, condition_score, condition_status, calibration_id,
        'real'
      );
  } catch (err) {
    // UNIQUE constraint on (device_id, sequence_no) → duplicate, silently ignore
    if (err.message && err.message.includes('UNIQUE')) {
      return res.json({ ok: true, serverTime: now, duplicate: true });
    }
    throw err;
  }

  // Update device last_seen
  prep('UPDATE devices SET last_seen=?, sensor_type=?, firmware=?, sample_rate_hz=? WHERE device_id=?')
    .run(now, b.sensorType || d.sensor_type, b.firmwareVersion || d.firmware, b.sampleRateHz || d.sample_rate_hz, d.device_id);

  // Update online state
  const state = getState(d.device_id);
  if (state.online !== true) {
    state.online = true;
    event(d.device_id, 'online', 'readings received');
  }

  // Evaluate alert conditions
  if (condition_status === 'WARNING' || condition_status === 'CRITICAL') {
    evaluateReading(d.device_id, combined_rms_g, condition_status);
  } else {
    // Reset persistence counter for non-anomaly readings
    state.persistCount = 0;
  }

  res.json({ ok: true, serverTime: now, conditionScore: condition_score, conditionStatus: condition_status });
});

app.post('/api/v1/heartbeat', deviceAuth, (req, res) => {
  const b   = req.body;
  const d   = req.dev;
  const now = Date.now();

  // Validate heartbeat fields (relaxed — all optional except deviceId)
  const errors = [];
  if (b.uptimeS !== undefined && !isFinNum(b.uptimeS, 0, 1e9)) errors.push('uptimeS');
  if (b.firmwareVersion !== undefined && (typeof b.firmwareVersion !== 'string' || b.firmwareVersion.length > 64)) errors.push('firmwareVersion');
  if (b.rssi !== undefined && b.rssi !== null && !isFinNum(b.rssi, -200, 0)) errors.push('rssi');
  if (b.sensorType !== undefined && !SENSORS.includes(b.sensorType)) errors.push('sensorType');
  if (errors.length) return res.status(400).json({ error: 'invalid heartbeat', fields: errors });

  prep('UPDATE devices SET last_heartbeat=?, firmware=?, uptime_s=?, rssi=?, sensor_type=? WHERE device_id=?')
    .run(now, b.firmwareVersion || d.firmware, b.uptimeS !== undefined ? Math.round(b.uptimeS) : d.uptime_s,
        b.rssi !== undefined ? b.rssi : d.rssi,
        b.sensorType || d.sensor_type, d.device_id);

  if (d.status === 'denied') return res.status(403).json({ error: 'device access denied', status: d.status });

  // Sensor error alert
  if (b.sensorOk === false && d.status === 'approved') {
    raiseAlert(d.device_id, 'sensor_error', 'sensor_error', 'critical',
      `Sensor not responding on ${d.device_id} — check wiring and address`);
    event(d.device_id, 'sensor_error', 'heartbeat sensorOk=false');
  }

  res.json({ ok: true, status: d.status, serverTime: now });
});

// ─── ADMIN ENDPOINTS ──────────────────────────────────────────────────────────

// List devices
app.get('/api/v1/devices', ...adminAuth, (req, res) => {
  const cfg = getCfg();
  const devices = db.prepare('SELECT * FROM devices ORDER BY created_at').all().map(d => fmtDevice(d, cfg));
  res.json({ ok: true, serverNow: Date.now(), devices });
});

// Register device
app.post('/api/v1/devices', ...adminAuth, (req, res) => {
  const b = (req.body && typeof req.body === 'object') ? req.body : {};
  const id   = String(b.deviceId || '').trim();
  const type = b.sensorType || 'MPU6050';
  const name = (b.displayName !== undefined && b.displayName !== null)
    ? String(b.displayName).trim().slice(0, 128) || null
    : null;

  if (!/^[a-z0-9][a-z0-9_-]{2,62}$/i.test(id)) {
    return res.status(400).json({ error: 'deviceId must be 3-63 chars: letters, digits, - or _' });
  }
  if (!SENSORS.includes(type)) {
    return res.status(400).json({ error: 'sensorType must be MPU6050 or MPU6500' });
  }
  if (db.prepare('SELECT 1 FROM devices WHERE device_id=?').get(id)) {
    return res.status(409).json({ error: 'device already exists' });
  }

  const token = newToken();
  prep('INSERT INTO devices(device_id,display_name,sensor_type,token_hash,created_at) VALUES(?,?,?,?,?)')
    .run(id, name, type, shaHex(token), Date.now());
  audit('device_registered', id, { sensorType: type });
  event(id, 'registered', type);

  res.status(201).json({ ok: true, deviceId: id, token, note: 'Token shown once — store it securely. It is never stored in plaintext.' });
});

// Get single device
app.get('/api/v1/devices/:deviceId', ...adminAuth, (req, res) => {
  const d = db.prepare('SELECT * FROM devices WHERE device_id=?').get(req.params.deviceId);
  if (!d) return res.status(404).json({ error: 'unknown device' });
  const cal = db.prepare('SELECT * FROM calibrations WHERE device_id=? AND active=1 ORDER BY ts DESC LIMIT 1').get(d.device_id);
  res.json({ ok: true, device: fmtDevice(d), calibration: cal || null });
});

// Patch device (rename / deactivate)
app.patch('/api/v1/devices/:deviceId', ...adminAuth, (req, res) => {
  const d = db.prepare('SELECT * FROM devices WHERE device_id=?').get(req.params.deviceId);
  if (!d) return res.status(404).json({ error: 'unknown device' });

  const updates = [];
  const args    = [];
  const audited = {};

  if (req.body && req.body.displayName !== undefined) {
    const name = String(req.body.displayName || '').trim().slice(0, 128);
    updates.push('display_name=?'); args.push(name || null);
    audited.displayName = name || null;
  }
  if (req.body && req.body.deactivated !== undefined) {
    const deact = req.body.deactivated ? 1 : 0;
    updates.push('deactivated=?'); args.push(deact);
    audited.deactivated = !!deact;
  }
  if (!updates.length) return res.status(400).json({ error: 'no updatable fields provided' });

  args.push(req.params.deviceId);
  db.prepare(`UPDATE devices SET ${updates.join(',')} WHERE device_id=?`).run(...args);
  audit('device_updated', req.params.deviceId, audited);

  res.json({ ok: true, device: fmtDevice(db.prepare('SELECT * FROM devices WHERE device_id=?').get(req.params.deviceId)) });
});

// Delete (soft-delete) device
app.delete('/api/v1/devices/:deviceId', ...adminAuth, (req, res) => {
  const r = db.prepare('UPDATE devices SET deactivated=1 WHERE device_id=?').run(req.params.deviceId);
  if (!r.changes) return res.status(404).json({ error: 'unknown device' });
  audit('device_deactivated', req.params.deviceId);
  res.json({ ok: true });
});

// Approve / Deny
app.post('/api/v1/devices/:deviceId/approve', ...adminAuth, (req, res) => {
  const r = db.prepare("UPDATE devices SET status='approved' WHERE device_id=?").run(req.params.deviceId);
  if (!r.changes) return res.status(404).json({ error: 'unknown device' });
  audit('device_approved', req.params.deviceId);
  event(req.params.deviceId, 'approved');
  res.json({ ok: true, status: 'approved' });
});

app.post('/api/v1/devices/:deviceId/deny', ...adminAuth, (req, res) => {
  const r = db.prepare("UPDATE devices SET status='denied' WHERE device_id=?").run(req.params.deviceId);
  if (!r.changes) return res.status(404).json({ error: 'unknown device' });
  audit('device_denied', req.params.deviceId);
  event(req.params.deviceId, 'denied');
  res.json({ ok: true, status: 'denied' });
});

// Rotate token
app.post('/api/v1/devices/:deviceId/rotate', ...adminAuth, (req, res) => {
  const token = newToken();
  const r = db.prepare('UPDATE devices SET token_hash=? WHERE device_id=?').run(shaHex(token), req.params.deviceId);
  if (!r.changes) return res.status(404).json({ error: 'unknown device' });
  audit('token_rotated', req.params.deviceId);
  res.json({ ok: true, deviceId: req.params.deviceId, token, note: 'Previous token is immediately invalid.' });
});

// Latest reading
app.get('/api/v1/devices/:deviceId/latest', ...adminAuth, (req, res) => {
  const d = db.prepare('SELECT * FROM devices WHERE device_id=?').get(req.params.deviceId);
  if (!d) return res.status(404).json({ error: 'unknown device' });
  const r = db.prepare(`
    SELECT id, ts, device_ts, sequence_no, firmware_ver, sensor_type, sample_rate_hz,
           rms_x_g, rms_y_g, rms_z_g, combined_rms_g,
           peak_x_g, peak_y_g, peak_z_g,
           sensor_status, vibration_ratio, condition_score, condition_status, calibration_id, source
    FROM readings WHERE device_id=? ORDER BY ts DESC LIMIT 1
  `).get(req.params.deviceId);
  res.json({ ok: true, serverNow: Date.now(), reading: r || null, device: fmtDevice(d) });
});

// History with pagination
app.get('/api/v1/devices/:deviceId/history', ...adminAuth, (req, res) => {
  const d = db.prepare('SELECT 1 FROM devices WHERE device_id=?').get(req.params.deviceId);
  if (!d) return res.status(404).json({ error: 'unknown device' });

  const lim = Math.min(Math.max(parseInt(req.query.limit) || 500, 1), 5000);
  const t   = v => { const n = /^\d+$/.test(v || '') ? +v : Date.parse(v); return Number.isFinite(n) ? n : null; };
  const since = t(req.query.since);
  const from  = t(req.query.from)  ?? 0;
  const to    = t(req.query.to)    ?? (Date.now() + 1);

  const cols = `id, ts, device_ts, sequence_no, firmware_ver, sensor_type, sample_rate_hz,
                rms_x_g, rms_y_g, rms_z_g, combined_rms_g,
                peak_x_g, peak_y_g, peak_z_g,
                sensor_status, vibration_ratio, condition_score, condition_status, calibration_id, source`;

  const items = since !== null
    ? db.prepare(`SELECT ${cols} FROM readings WHERE device_id=? AND ts>? ORDER BY ts ASC LIMIT ?`).all(req.params.deviceId, since, lim)
    : db.prepare(`SELECT ${cols} FROM readings WHERE device_id=? AND ts>=? AND ts<=? ORDER BY ts DESC LIMIT ?`).all(req.params.deviceId, from, to, lim).reverse();

  res.json({ ok: true, serverNow: Date.now(), count: items.length, items });
});

// Device status
app.get('/api/v1/devices/:deviceId/status', ...adminAuth, (req, res) => {
  const d = db.prepare('SELECT * FROM devices WHERE device_id=?').get(req.params.deviceId);
  if (!d) return res.status(404).json({ error: 'unknown device' });

  const cfg = getCfg();
  const now = Date.now();
  const freshMs   = cfg.fresh_s   * 1000;
  const staleMs   = cfg.stale_s   * 1000;

  const lastSeen      = d.last_seen      || null;
  const lastHeartbeat = d.last_heartbeat || null;
  const hasActivity   = lastSeen || lastHeartbeat;

  let connectionStatus;
  if (!hasActivity) {
    connectionStatus = d.status === 'approved' ? 'ONLINE_AWAITING' : 'OFFLINE';
  } else if (lastSeen && now - lastSeen <= freshMs) {
    connectionStatus = 'ONLINE_RECEIVING';
  } else if (lastSeen && now - lastSeen <= staleMs) {
    connectionStatus = 'STALE';
  } else if (lastHeartbeat && now - lastHeartbeat <= staleMs) {
    connectionStatus = 'STALE';
  } else {
    connectionStatus = 'OFFLINE';
  }

  const cal = db.prepare('SELECT 1 FROM calibrations WHERE device_id=? AND active=1').get(d.device_id);
  const latestReading = db.prepare('SELECT sensor_status FROM readings WHERE device_id=? ORDER BY ts DESC LIMIT 1').get(d.device_id);

  res.json({
    ok: true,
    deviceId:           d.device_id,
    connectionStatus,
    lastSeen,
    lastHeartbeat,
    isCalibrated:       !!cal,
    sensorOk:           !latestReading || latestReading.sensor_status !== 'error',
    firmware:           d.firmware || null,
    rssi:               d.rssi !== undefined ? d.rssi : null,
    uptimeS:            d.uptime_s || null,
    freshThresholdS:    cfg.fresh_s,
    staleThresholdS:    cfg.stale_s,
    offlineThresholdS:  cfg.offline_s,
  });
});

// Calibrate
app.post('/api/v1/devices/:deviceId/calibrate', ...adminAuth, (req, res) => {
  const d = db.prepare('SELECT 1 FROM devices WHERE device_id=?').get(req.params.deviceId);
  if (!d) return res.status(404).json({ error: 'unknown device' });

  const b = (req.body && typeof req.body === 'object') ? req.body : {};
  const errors = [];
  if (!isFinNum(b.baselineRmsG, 0.0001, 100)) errors.push('baselineRmsG (positive number)');
  if (!Number.isInteger(b.windowCount) || b.windowCount < 1 || b.windowCount > 10000)   errors.push('windowCount (integer 1-10000)');
  if (!Number.isInteger(b.validWindows) || b.validWindows < 0 || b.validWindows > b.windowCount) errors.push('validWindows (non-negative integer)');
  if (!Number.isInteger(b.invalidWindows) || b.invalidWindows < 0 || b.invalidWindows > b.windowCount) errors.push('invalidWindows (non-negative integer)');
  if (b.sensorType !== undefined && b.sensorType !== null && !SENSORS.includes(b.sensorType)) errors.push('sensorType (MPU6050|MPU6500)');
  if (b.firmwareVer !== undefined && b.firmwareVer !== null && (typeof b.firmwareVer !== 'string' || b.firmwareVer.length > 64)) errors.push('firmwareVer (string, max 64 chars)');
  if (b.note !== undefined && b.note !== null && (typeof b.note !== 'string' || b.note.length > 500)) errors.push('note (string, max 500 chars)');
  if (errors.length) return res.status(400).json({ error: 'invalid calibration data', fields: errors });

  const now = Date.now();
  // Deactivate previous calibrations
  db.prepare('UPDATE calibrations SET active=0 WHERE device_id=?').run(req.params.deviceId);

  const r = prep(`INSERT INTO calibrations(device_id,ts,baseline_rms_g,window_count,valid_windows,invalid_windows,sensor_type,firmware_ver,active,note)
                  VALUES(?,?,?,?,?,?,?,?,1,?)`)
    .run(req.params.deviceId, now, b.baselineRmsG, b.windowCount, b.validWindows, b.invalidWindows,
         b.sensorType || null, b.firmwareVer || null, b.note ? b.note.slice(0, 500) : null);

  audit('calibration_saved', req.params.deviceId, { baselineRmsG: b.baselineRmsG, windowCount: b.windowCount });
  raiseAlert(req.params.deviceId, 'calibration_changed', 'calibration_changed', 'info',
    `Calibration updated for ${req.params.deviceId}: baseline=${b.baselineRmsG}g`);

  res.status(201).json({ ok: true, id: r.lastInsertRowid, baselineRmsG: b.baselineRmsG, ts: now });
});

// Alerts
app.get('/api/v1/alerts', ...adminAuth, (req, res) => {
  const lim = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 500);
  const where = [], args = [];
  if (req.query.deviceId) { where.push('device_id=?'); args.push(String(req.query.deviceId).slice(0, 63)); }
  if (req.query.type)     { where.push('type=?');      args.push(String(req.query.type).slice(0, 64)); }
  if (req.query.ack === '0' || req.query.ack === '1') { where.push('acknowledged=?'); args.push(+req.query.ack); }
  const sql = `SELECT * FROM alerts ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ts DESC LIMIT ?`;
  res.json({ ok: true, alerts: db.prepare(sql).all(...args, lim) });
});

app.post('/api/v1/alerts/:alertId/acknowledge', ...adminAuth, (req, res) => {
  if (!/^\d+$/.test(req.params.alertId)) return res.status(400).json({ error: 'invalid alertId' });
  const note = (req.body && typeof req.body.note === 'string') ? req.body.note.slice(0, 500) : '';
  const r = db.prepare('UPDATE alerts SET acknowledged=1, note=?, acknowledged_at=? WHERE id=?')
    .run(note, Date.now(), Number(req.params.alertId));
  r.changes ? res.json({ ok: true }) : res.status(404).json({ error: 'unknown alert' });
});

// Settings
app.get('/api/v1/settings', ...adminAuth, (req, res) => res.json({ ok: true, settings: getCfg() }));

app.put('/api/v1/settings', ...adminAuth, (req, res) => {
  const body = req.body || {};
  const errors = [];
  for (const [k, v] of Object.entries(body)) {
    if (!(k in CONFIG_RANGES)) { errors.push(`unknown key: ${k}`); continue; }
    if (!isFinNum(v, ...CONFIG_RANGES[k])) errors.push(`${k} out of range [${CONFIG_RANGES[k].join(', ')}]`);
  }
  if (errors.length) return res.status(400).json({ error: 'invalid settings', fields: errors });

  for (const [k, v] of Object.entries(body)) {
    if (k in CONFIG_RANGES) {
      db.prepare('INSERT INTO app_config(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
        .run(k, String(v));
    }
  }
  audit('settings_updated', null, body);
  res.json({ ok: true, settings: getCfg() });
});

// Audit log
app.get('/api/v1/audit', ...adminAuth, (req, res) => {
  const lim = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 1000);
  const entries = db.prepare('SELECT * FROM audit_log ORDER BY ts DESC LIMIT ?').all(lim);
  res.json({ ok: true, entries });
});

// ─── DEMO ENDPOINTS ───────────────────────────────────────────────────────────
const DEMO_DEVICE_ID  = 'DEMO-DEVICE-01';
const DEMO_BASELINE_G = 0.015;
const DEMO_CFG = { critical_ratio: 2.0, warn_ratio: 1.5, baseline_floor_g: 0.001 };

function genDemoReading(index, baseTs) {
  const t = baseTs - (299 - index) * 1000;
  // Oscillate with occasional spike
  const spike   = (index % 47 === 0) ? 2.2 : 1.0;  // ratio spike every 47 points
  const wave    = 1.0 + 0.3 * Math.sin(index * 0.15);
  const ratio   = wave * spike;
  const combined_rms_g = DEMO_BASELINE_G * ratio;
  const rms_x_g = combined_rms_g * 0.5;
  const rms_y_g = combined_rms_g * 0.6;
  const rms_z_g = combined_rms_g * 0.7;
  const { score, status } = calcConditionScore(combined_rms_g, DEMO_BASELINE_G, DEMO_CFG);
  return {
    ts:               t,
    device_id:        DEMO_DEVICE_ID,
    rms_x_g, rms_y_g, rms_z_g, combined_rms_g,
    vibration_ratio:  ratio,
    condition_score:  score,
    condition_status: status,
    source:           'demo',
  };
}

app.get('/api/v1/demo/latest', pubRateLimit, (req, res) => {
  const now = Date.now();
  const r = genDemoReading(299, now);
  res.json({ ok: true, serverNow: now, reading: r });
});

app.get('/api/v1/demo/history', pubRateLimit, (req, res) => {
  const now   = Date.now();
  const lim   = Math.min(Math.max(parseInt(req.query.limit, 10) || 300, 1), 300);
  const items = Array.from({ length: lim }, (_, i) => genDemoReading(300 - lim + i, now));
  res.json({ ok: true, serverNow: now, count: items.length, items });
});

// ─── Error handling ───────────────────────────────────────────────────────────
app.use('/api', (req, res) => res.status(404).json({ error: 'not found' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'malformed JSON' });
  if (err.type === 'entity.too.large')   return res.status(413).json({ error: 'payload too large' });
  console.error('[server error]', err.message || err);
  res.status(500).json({ error: 'server error' });
});

// ─── Entrypoint ───────────────────────────────────────────────────────────────
if (require.main === module) {
  app.listen(+PORT, '0.0.0.0', () => console.log(`RailGuard listening on http://0.0.0.0:${PORT}`));
}

module.exports = app;
module.exports.calcConditionScore = calcConditionScore;
