export type DeviceStatus = 'pending' | 'approved' | 'denied';

export type ConnectionStatus =
  | 'ONLINE_RECEIVING'
  | 'ONLINE_AWAITING'
  | 'STALE'
  | 'OFFLINE'
  | 'NOT_REGISTERED'
  | 'SENSOR_ERROR'
  | 'AUTH_ERROR'
  | 'BACKEND_UNAVAILABLE';

export type ConditionStatus =
  | 'NORMAL'
  | 'WARNING'
  | 'CRITICAL'
  | 'UNKNOWN'
  | 'SENSOR_ERROR'
  | 'NOT_CALIBRATED';

export type AlertSeverity = 'info' | 'warning' | 'critical';

export type AlertType =
  | 'vibration'
  | 'hardware'
  | 'offline'
  | 'calibration'
  | 'sensor_error'
  | 'calibration_changed';

export interface Device {
  deviceId: string;
  displayName?: string | null;
  sensorType: 'MPU6050' | 'MPU6500';
  status: DeviceStatus;
  deactivated: boolean;
  firmware?: string | null;
  lastSeen?: number | null;
  lastHeartbeat?: number | null;
  uptimeS?: number | null;
  rssi?: number | null;
  sampleRateHz?: number | null;
  online: boolean;
  createdAt: number;
}

export interface Reading {
  id?: number;
  ts: number;
  device_ts?: string | null;
  sequence_no?: number | null;
  firmware_ver?: string | null;
  sensor_type?: string | null;
  sample_rate_hz?: number | null;
  sample_count?: number | null;
  rms_x_g?: number | null;
  rms_y_g?: number | null;
  rms_z_g?: number | null;
  combined_rms_g: number;
  peak_x_g?: number | null;
  peak_y_g?: number | null;
  peak_z_g?: number | null;
  sensor_status: 'ok' | 'error' | 'unknown';
  vibration_ratio?: number | null;
  condition_score?: number | null;
  condition_status: ConditionStatus;
  calibration_id?: number | null;
  source: 'real' | 'demo';
}

export interface DeviceStatusInfo {
  ok: boolean;
  deviceId: string;
  connectionStatus: ConnectionStatus;
  lastSeen?: number | null;
  lastHeartbeat?: number | null;
  isCalibrated: boolean;
  sensorOk: boolean;
  firmware?: string | null;
  rssi?: number | null;
  uptimeS?: number | null;
  freshThresholdS: number;
  staleThresholdS: number;
  offlineThresholdS: number;
}

export interface Alert {
  id: number;
  device_id: string;
  ts: number;
  type: AlertType;
  severity: AlertSeverity;
  message: string;
  source: 'real' | 'demo';
  acknowledged: number | boolean;
  note?: string | null;
  acknowledged_at?: number | null;
  resolved_at?: number | null;
}

export interface Calibration {
  id: number;
  device_id: string;
  ts: number;
  baseline_rms_g: number;
  window_count: number;
  valid_windows: number;
  invalid_windows: number;
  sensor_type?: string | null;
  firmware_ver?: string | null;
  active: number | boolean;
  note?: string | null;
}

export interface AuditEntry {
  id: number;
  ts: number;
  actor: string;
  action: string;
  target?: string | null;
  detail?: string | null;
}

export interface AppSettings {
  critical_ratio: number;
  warn_ratio: number;
  baseline_floor_g: number;
  fresh_s: number;
  stale_s: number;
  offline_s: number;
  cooldown_s: number;
  persist_windows: number;
  retention_days: number;
  cal_windows: number;
}

export type AppMode = 'real' | 'demo';
