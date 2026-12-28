'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { AppMode, Device } from '@/types';
import { api, ApiError } from '@/lib/api';
import { getAdminKey, setAdminKey as persistAdminKey, clearAdminKey as wipeAdminKey } from '@/lib/auth';

interface ModeContextType {
  mode: AppMode;
  setMode: (mode: AppMode) => void;
  selectedDeviceId: string | null;
  setSelectedDeviceId: (id: string | null) => void;
  devices: Device[];
  isLoadingDevices: boolean;
  refreshDevices: () => Promise<void>;
  adminKey: string | null;
  saveAdminKey: (key: string) => void;
  removeAdminKey: () => void;
  isKeyModalOpen: boolean;
  setIsKeyModalOpen: (open: boolean) => void;
  backendHealthy: boolean | null;
  serverTime: number | null;
}

const ModeContext = createContext<ModeContextType | undefined>(undefined);

export function ModeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setModeState] = useState<AppMode>('demo');
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
  const [devices, setDevices] = useState<Device[]>([]);
  const [isLoadingDevices, setIsLoadingDevices] = useState(false);
  const [adminKey, setAdminKeyState] = useState<string | null>(null);
  const [isKeyModalOpen, setIsKeyModalOpen] = useState(false);
  const [backendHealthy, setBackendHealthy] = useState<boolean | null>(null);
  const [serverTime, setServerTime] = useState<number | null>(null);

  // Initialize from sessionStorage / localStorage
  useEffect(() => {
    const savedMode = localStorage.getItem('rg_mode') as AppMode;
    if (savedMode === 'real' || savedMode === 'demo') {
      setModeState(savedMode);
    }
    const currentKey = getAdminKey();
    setAdminKeyState(currentKey);

    // Initial health check
    checkHealth();
    const interval = setInterval(checkHealth, 10000);
    return () => clearInterval(interval);
  }, []);

  const checkHealth = async () => {
    try {
      const res = await api.health();
      setBackendHealthy(res.ok);
      setServerTime(res.serverTime);
    } catch {
      setBackendHealthy(false);
    }
  };

  const setMode = (newMode: AppMode) => {
    setModeState(newMode);
    localStorage.setItem('rg_mode', newMode);
  };

  const saveAdminKey = (key: string) => {
    persistAdminKey(key);
    setAdminKeyState(key);
    setIsKeyModalOpen(false);
    refreshDevices();
  };

  const removeAdminKey = () => {
    wipeAdminKey();
    setAdminKeyState(null);
    setDevices([]);
  };

  const refreshDevices = useCallback(async () => {
    if (!adminKey) return;
    setIsLoadingDevices(true);
    try {
      const res = await api.devices.list();
      setDevices(res.devices || []);
      if (!selectedDeviceId && res.devices && res.devices.length > 0) {
        // Prefer first approved device, or simply first device
        const approved = res.devices.find((d) => d.status === 'approved' && !d.deactivated);
        setSelectedDeviceId(approved ? approved.deviceId : res.devices[0].deviceId);
      }
    } catch (err: any) {
      if (err instanceof ApiError && err.status === 401) {
        setAdminKeyState(null);
      }
    } finally {
      setIsLoadingDevices(false);
    }
  }, [adminKey, selectedDeviceId]);

  useEffect(() => {
    if (adminKey) {
      refreshDevices();
    }
  }, [adminKey, refreshDevices]);

  return (
    <ModeContext.Provider
      value={{
        mode,
        setMode,
        selectedDeviceId,
        setSelectedDeviceId,
        devices,
        isLoadingDevices,
        refreshDevices,
        adminKey,
        saveAdminKey,
        removeAdminKey,
        isKeyModalOpen,
        setIsKeyModalOpen,
        backendHealthy,
        serverTime,
      }}
    >
      {children}
    </ModeContext.Provider>
  );
}

export function useMode() {
  const context = useContext(ModeContext);
  if (!context) {
    throw new Error('useMode must be used within a ModeProvider');
  }
  return context;
}
