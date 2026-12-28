-- RailGuard database schema v3
-- Units: acceleration in g, timestamps as epoch-milliseconds (UTC)
-- Run via DatabaseSync.exec() on startup — all CREATE TABLE/INDEX are IF NOT EXISTS so re-running is safe.

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- ---------------------------------------------------------------------------
-- Devices
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS devices(
  device_id      TEXT PRIMARY KEY,
  display_name   TEXT,
  sensor_type    TEXT NOT NULL DEFAULT 'MPU6050' CHECK(sensor_type IN('MPU6050','MPU6500')),
  token_hash     TEXT NOT NULL UNIQUE,
  status         TEXT NOT NULL DEFAULT 'pending' CHECK(status IN('pending','approved','denied')),
  deactivated    INTEGER NOT NULL DEFAULT 0,
  firmware       TEXT,
  last_seen      INTEGER,       -- epoch ms, server receipt time of last valid reading
  last_heartbeat INTEGER,
  uptime_s       INTEGER,
  rssi           INTEGER,
  sample_rate_hz REAL,
  created_at     INTEGER NOT NULL
);

-- ---------------------------------------------------------------------------
-- Calibrations (defined before readings because readings.calibration_id references it)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS calibrations(
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id       TEXT NOT NULL REFERENCES devices(device_id),
  ts              INTEGER NOT NULL,
  baseline_rms_g  REAL NOT NULL,    -- MEDIAN combinedRmsG of valid windows
  window_count    INTEGER NOT NULL,  -- windows requested (default 30)
  valid_windows   INTEGER NOT NULL,
  invalid_windows INTEGER NOT NULL,
  sensor_type     TEXT,
  firmware_ver    TEXT,
  active          INTEGER NOT NULL DEFAULT 1,
  note            TEXT
);
CREATE INDEX IF NOT EXISTS idx_cal_dev ON calibrations(device_id, active);

-- ---------------------------------------------------------------------------
-- Telemetry readings
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS readings(
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id       TEXT NOT NULL REFERENCES devices(device_id),
  ts              INTEGER NOT NULL,   -- server receipt time, epoch ms UTC (authoritative)
  device_ts       TEXT,               -- device ISO 8601 timestamp (optional)
  sequence_no     INTEGER,            -- device sequence counter for dedup
  firmware_ver    TEXT,
  sensor_type     TEXT,
  sample_rate_hz  REAL,
  sample_count    INTEGER,
  -- Per-axis dynamic RMS (DC-removed) in g
  rms_x_g         REAL,
  rms_y_g         REAL,
  rms_z_g         REAL,
  combined_rms_g  REAL NOT NULL,     -- sqrt(rmsX²+rmsY²+rmsZ²) or vibrationRms legacy
  -- Peak absolute dynamic acceleration in window, per axis, in g
  peak_x_g        REAL,
  peak_y_g        REAL,
  peak_z_g        REAL,
  sensor_status   TEXT NOT NULL DEFAULT 'ok' CHECK(sensor_status IN('ok','error','unknown')),
  -- Condition result (computed by backend at ingestion)
  vibration_ratio REAL,              -- combined_rms_g / max(baseline, floor)
  condition_score INTEGER,           -- 0-100; NULL = not calibrated
  condition_status TEXT,             -- NORMAL | WARNING | CRITICAL | UNKNOWN | SENSOR_ERROR | NOT_CALIBRATED
  calibration_id  INTEGER REFERENCES calibrations(id),
  source          TEXT NOT NULL DEFAULT 'real' CHECK(source IN('real','demo'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_readings_dedup ON readings(device_id, sequence_no) WHERE sequence_no IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_readings_dev_ts ON readings(device_id, ts);

-- ---------------------------------------------------------------------------
-- Alerts
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS alerts(
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id       TEXT NOT NULL,
  ts              INTEGER NOT NULL,
  type            TEXT NOT NULL,
  severity        TEXT NOT NULL CHECK(severity IN('warning','critical','info')),
  message         TEXT NOT NULL,
  source          TEXT NOT NULL DEFAULT 'real',
  acknowledged    INTEGER NOT NULL DEFAULT 0,
  acknowledged_by TEXT,
  note            TEXT,
  acknowledged_at INTEGER,
  resolved_at     INTEGER,
  resolution_note TEXT
);
CREATE INDEX IF NOT EXISTS idx_alerts_ts     ON alerts(ts);
CREATE INDEX IF NOT EXISTS idx_alerts_dev_ts ON alerts(device_id, ts);

-- ---------------------------------------------------------------------------
-- Audit log
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_log(
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  ts      INTEGER NOT NULL,
  actor   TEXT NOT NULL DEFAULT 'admin',
  action  TEXT NOT NULL,
  target  TEXT,
  detail  TEXT
);
CREATE INDEX IF NOT EXISTS idx_audit_ts ON audit_log(ts);

-- ---------------------------------------------------------------------------
-- Application configuration (key-value, admin-editable)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS app_config(
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Seed defaults if they don't exist yet
INSERT OR IGNORE INTO app_config(key,value) VALUES
  ('critical_ratio',  '2.0'),
  ('warn_ratio',      '1.5'),
  ('baseline_floor_g','0.001'),
  ('fresh_s',         '10'),
  ('stale_s',         '30'),
  ('offline_s',       '60'),
  ('cooldown_s',      '30'),
  ('persist_windows', '3'),
  ('retention_days',  '30'),
  ('cal_windows',     '30');

-- ---------------------------------------------------------------------------
-- Events / connection log
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS events(
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id TEXT,
  ts        INTEGER NOT NULL,
  kind      TEXT NOT NULL,
  detail    TEXT
);
CREATE INDEX IF NOT EXISTS idx_events_dev_ts ON events(device_id, ts);

-- ---------------------------------------------------------------------------
-- Demo readings (isolated from real data)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS demo_readings(
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  ts             INTEGER NOT NULL,
  rms_x_g        REAL,
  rms_y_g        REAL,
  rms_z_g        REAL,
  combined_rms_g REAL,
  peak_x_g       REAL,
  peak_y_g       REAL,
  peak_z_g       REAL,
  condition_score  INTEGER,
  condition_status TEXT,
  vibration_ratio  REAL
);
