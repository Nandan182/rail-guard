'use client';

import {
  Device,
  Reading,
  DeviceStatusInfo,
  Alert,
  Calibration,
  AuditEntry,
  AppSettings,
} from '@/types';
import { getAdminKey, clearAdminKey } from './auth';

const API_BASE = '/api/v1';

export class ApiError extends Error {
  status?: number;
  data?: any;
  constructor(message: string, status?: number, data?: any) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

async function request<T>(
  path: string,
  opts: RequestInit = {},
  requireAuth = true
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(opts.headers as Record<string, string>),
  };

  if (requireAuth) {
    const key = getAdminKey();
    if (!key) {
      throw new ApiError('Admin authorization key is required. Please authenticate.', 401);
    }
    headers['Authorization'] = `Bearer ${key}`;
  }

  const url = `${API_BASE}${path}`;
  let res: Response;
  try {
    res = await fetch(url, { ...opts, headers });
  } catch (err: any) {
    throw new ApiError(`Network request failed: ${err.message || 'Unable to connect to backend'}`);
  }

  const data = await res.json().catch(() => ({}));

  if (res.status === 401) {
    clearAdminKey();
    throw new ApiError(data.error || 'Invalid administrator key', 401, data);
  }

  if (!res.ok) {
    throw new ApiError(data.error || `Server returned HTTP ${res.status}`, res.status, data);
  }

  return data as T;
}

export interface CalibrationPayload {
  baselineRmsG: number;
  windowCount: number;
  validWindows: number;
  invalidWindows: number;
  sensorType?: string;
  firmwareVer?: string;
  note?: string;
}

export const api = {
  health: () => request<{ ok: boolean; name: string; serverTime: number }>('/health', {}, false),

  devices: {
    list: () =>
      request<{ ok: boolean; serverNow: number; devices: Device[] }>('/devices'),

    get: (id: string) =>
      request<{ ok: boolean; device: Device; calibration: Calibration | null }>(`/devices/${encodeURIComponent(id)}`),

    create: (deviceId: string, sensorType: 'MPU6050' | 'MPU6500' = 'MPU6050', displayName?: string) =>
      request<{ ok: boolean; deviceId: string; token: string; note: string }>('/devices', {
        method: 'POST',
        body: JSON.stringify({ deviceId, sensorType, displayName }),
      }),

    patch: (id: string, updates: { displayName?: string; deactivated?: boolean }) =>
      request<{ ok: boolean; device: Device }>(`/devices/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(updates),
      }),

    delete: (id: string) =>
      request<{ ok: boolean }>(`/devices/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }),

    approve: (id: string) =>
      request<{ ok: boolean; status: string }>(`/devices/${encodeURIComponent(id)}/approve`, {
        method: 'POST',
      }),

    deny: (id: string) =>
      request<{ ok: boolean; status: string }>(`/devices/${encodeURIComponent(id)}/deny`, {
        method: 'POST',
      }),

    rotate: (id: string) =>
      request<{ ok: boolean; deviceId: string; token: string; note: string }>(
        `/devices/${encodeURIComponent(id)}/rotate`,
        { method: 'POST' }
      ),

    latest: (id: string) =>
      request<{ ok: boolean; serverNow: number; reading: Reading | null; device: Device }>(
        `/devices/${encodeURIComponent(id)}/latest`
      ),

    history: (
      id: string,
      params?: { limit?: number; since?: number; from?: number; to?: number }
    ) => {
      const q = new URLSearchParams();
      if (params?.limit) q.set('limit', String(params.limit));
      if (params?.since) q.set('since', String(params.since));
      if (params?.from) q.set('from', String(params.from));
      if (params?.to) q.set('to', String(params.to));
      const qs = q.toString();
      return request<{ ok: boolean; serverNow: number; count: number; items: Reading[] }>(
        `/devices/${encodeURIComponent(id)}/history${qs ? `?${qs}` : ''}`
      );
    },

    status: (id: string) =>
      request<DeviceStatusInfo>(`/devices/${encodeURIComponent(id)}/status`),

    calibrate: (id: string, payload: CalibrationPayload) =>
      request<{ ok: boolean; id: number; baselineRmsG: number; ts: number }>(
        `/devices/${encodeURIComponent(id)}/calibrate`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      ),
  },

  alerts: {
    list: (params?: { deviceId?: string; type?: string; ack?: '0' | '1'; limit?: number }) => {
      const q = new URLSearchParams();
      if (params?.deviceId) q.set('deviceId', params.deviceId);
      if (params?.type) q.set('type', params.type);
      if (params?.ack) q.set('ack', params.ack);
      if (params?.limit) q.set('limit', String(params.limit));
      const qs = q.toString();
      return request<{ ok: boolean; alerts: Alert[] }>(`/alerts${qs ? `?${qs}` : ''}`);
    },

    acknowledge: (id: number, note?: string) =>
      request<{ ok: boolean }>(`/alerts/${id}/acknowledge`, {
        method: 'POST',
        body: JSON.stringify({ note: note || '' }),
      }),
  },

  settings: {
    get: () => request<{ ok: boolean; settings: AppSettings }>('/settings'),
    update: (updates: Partial<AppSettings>) =>
      request<{ ok: boolean; settings: AppSettings }>('/settings', {
        method: 'PUT',
        body: JSON.stringify(updates),
      }),
  },

  audit: {
    list: (limit = 100) =>
      request<{ ok: boolean; entries: AuditEntry[] }>(`/audit?limit=${limit}`),
  },

  demo: {
    latest: () =>
      request<{ ok: boolean; serverNow: number; reading: Reading }>('/demo/latest', {}, false),
    history: (limit = 300) =>
      request<{ ok: boolean; serverNow: number; count: number; items: Reading[] }>(
        `/demo/history?limit=${limit}`,
        {},
        false
      ),
  },
};
