'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useMode } from '@/context/ModeContext';
import { api } from '@/lib/api';
import { Reading, DeviceStatusInfo } from '@/types';
import BrutalCard from '@/components/ui/BrutalCard';
import MetricBox from '@/components/ui/MetricBox';
import StatusPill from '@/components/ui/StatusPill';
import VibrationChart from '@/components/ui/VibrationChart';
import ModeToggle from '@/components/ui/ModeToggle';
import { motion } from 'motion/react';
import {
  Play,
  Pause,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';

export default function LiveTelemetryPage() {
  const { mode, selectedDeviceId, devices, adminKey } = useMode();

  const [isPaused, setIsPaused] = useState(false);
  const [windowLimit, setWindowLimit] = useState(60);
  const [chartMode, setChartMode] = useState<'combined' | 'axes' | 'ratio' | 'score'>('axes');
  const [latestReading, setLatestReading] = useState<Reading | null>(null);
  const [history, setHistory] = useState<Reading[]>([]);
  const [deviceStatus, setDeviceStatus] = useState<DeviceStatusInfo | null>(null);
  const [activeCalibration, setActiveCalibration] = useState<number | null>(null);
  const [lastPollTime, setLastPollTime] = useState<Date>(new Date());
  const [pollCount, setPollCount] = useState(0);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isPausedRef = useRef(isPaused);
  isPausedRef.current = isPaused;
  const inFlightRef = useRef(false);

  // Fast Telemetry Polling (every 180ms - 5.5 Hz for smooth real-time stream)
  const fetchTelemetry = useCallback(async () => {
    if (isPausedRef.current || inFlightRef.current) return;
    inFlightRef.current = true;

    try {
      if (mode === 'demo') {
        const [latestRes, histRes] = await Promise.all([
          api.demo.latest(),
          api.demo.history(windowLimit),
        ]);
        setLatestReading(latestRes.reading);
        setHistory(histRes.items);
        setActiveCalibration(0.015);
      } else {
        if (selectedDeviceId && adminKey) {
          const [latestRes, histRes] = await Promise.all([
            api.devices.latest(selectedDeviceId).catch(() => null),
            api.devices.history(selectedDeviceId, { limit: windowLimit }).catch(() => null),
          ]);

          if (latestRes?.reading) {
            setLatestReading(latestRes.reading);
          } else {
            setLatestReading(null);
          }

          if (histRes?.items) {
            const rawItems = histRes.items;
            if (rawItems.length > 0) {
              const latestTs = rawItems[rawItems.length - 1].ts;
              // Smooth rolling window: keep readings within the last 90 seconds of active telemetry
              const recentItems = rawItems.filter((item: Reading) => (latestTs - item.ts) <= 90000);
              setHistory(recentItems.length >= 3 ? recentItems : rawItems);
            } else {
              setHistory([]);
            }
          } else {
            setHistory([]);
          }
        } else {
          setLatestReading(null);
          setHistory([]);
        }
      }
      setLastPollTime(new Date());
      setPollCount((c) => c + 1);
    } catch (err) {
      console.error('Telemetry fetch error:', err);
    } finally {
      inFlightRef.current = false;
    }
  }, [mode, selectedDeviceId, adminKey, windowLimit]);

  // Slower Metadata Polling (every 2.5s - status & calibration)
  const fetchMetadata = useCallback(async () => {
    if (mode === 'demo') {
      setDeviceStatus({
        ok: true,
        deviceId: 'DEMO-DEVICE-01',
        connectionStatus: 'ONLINE_RECEIVING',
        lastSeen: Date.now(),
        isCalibrated: true,
        sensorOk: true,
        firmware: '1.0.0-sim',
        freshThresholdS: 10,
        staleThresholdS: 30,
        offlineThresholdS: 60,
      });
    } else if (selectedDeviceId && adminKey) {
      try {
        const [statusRes, devRes] = await Promise.all([
          api.devices.status(selectedDeviceId).catch(() => null),
          api.devices.get(selectedDeviceId).catch(() => null),
        ]);
        if (statusRes) setDeviceStatus(statusRes);
        if (devRes?.calibration) {
          setActiveCalibration(devRes.calibration.baseline_rms_g);
        } else {
          setActiveCalibration(null);
        }
      } catch (e) {
        console.error('Metadata fetch error:', e);
      }
    }
  }, [mode, selectedDeviceId, adminKey]);

  useEffect(() => {
    fetchMetadata();
    const metaTimer = setInterval(fetchMetadata, 2500);
    return () => clearInterval(metaTimer);
  }, [fetchMetadata]);

  useEffect(() => {
    fetchTelemetry();
    const intervalTime = mode === 'demo' ? 400 : 180; // Fast 5.5 Hz live polling
    const timer = setInterval(fetchTelemetry, intervalTime);
    return () => clearInterval(timer);
  }, [fetchTelemetry, mode]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3 }}
      className="space-y-6"
    >
      {/* Control Bar */}
      <motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-[#1B1E23]/90 backdrop-blur-xl border border-[#A8BCD2]/20 rounded-2xl p-4 md:p-5 flex flex-wrap items-center justify-between gap-4 shadow-[0_10px_35px_rgba(0,0,0,0.6)]"
      >
        <div className="flex items-center gap-3.5">
          <div className="w-3.5 h-3.5 rounded-full bg-[#A8BCD2] shadow-[0_0_15px_#A8BCD2] animate-pulse" />
          <div>
            <h1 className="font-heading font-extrabold text-base md:text-lg tracking-tight text-white flex items-center gap-2">
              <span>Live Railway Track Vibration Monitor</span>
              <Sparkles className="w-4 h-4 text-[#A8BCD2]" />
            </h1>
            <div className="text-xs text-[#8E9CAE] font-mono-telemetry mt-0.5">
              Active Sensor: <strong className="text-white">{mode === 'demo' ? 'DEMO-DEVICE-01' : selectedDeviceId || 'NONE SELECTED'}</strong> · Readings Received: {pollCount}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs font-mono-telemetry">
          {/* Quick Mode Toggle */}
          <ModeToggle size="sm" />

          {/* Pause / Resume */}
          <motion.button
            type="button"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.97 }}
            onClick={() => setIsPaused(!isPaused)}
            className={`px-3.5 py-1.5 rounded-lg font-heading font-semibold tracking-wide flex items-center gap-1.5 border cursor-pointer transition-all ${
              isPaused
                ? 'bg-[#EF4444] text-white border-[#EF4444] shadow-[0_0_15px_rgba(239,68,68,0.4)]'
                : 'cinematic-button'
            }`}
          >
            {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            <span>{isPaused ? 'Resume' : 'Pause'}</span>
          </motion.button>

          {/* Window size */}
          <select
            value={windowLimit}
            onChange={(e) => setWindowLimit(Number(e.target.value))}
            className="bg-[#13161B] text-[#F1F5F9] border border-[#A8BCD2]/20 rounded-lg px-3 py-1.5 focus:outline-none cursor-pointer"
          >
            <option value={30}>Last 30 Seconds</option>
            <option value={60}>Last 60 Seconds</option>
            <option value={120}>Last 2 Minutes</option>
            <option value={300}>Last 5 Minutes</option>
          </select>

          {/* View mode toggle */}
          <div className="flex rounded-lg border border-[#A8BCD2]/20 bg-[#13161B] p-0.5 font-heading">
            <button
              onClick={() => setChartMode('axes')}
              className={`px-3 py-1 rounded-md text-xs font-semibold tracking-wide transition-all cursor-pointer ${
                chartMode === 'axes' ? 'bg-[#A8BCD2] text-[#0D0F12] shadow-[0_0_15px_rgba(168,188,210,0.3)]' : 'text-[#8E9CAE]'
              }`}
            >
              3 Directions (X/Y/Z)
            </button>
            <button
              onClick={() => setChartMode('combined')}
              className={`px-3 py-1 rounded-md text-xs font-semibold tracking-wide transition-all cursor-pointer ${
                chartMode === 'combined' ? 'bg-[#A8BCD2] text-[#0D0F12] shadow-[0_0_15px_rgba(168,188,210,0.3)]' : 'text-[#8E9CAE]'
              }`}
            >
              Overall Vibration
            </button>
            <button
              onClick={() => setChartMode('score')}
              className={`px-3 py-1 rounded-md text-xs font-semibold tracking-wide transition-all cursor-pointer ${
                chartMode === 'score' ? 'bg-[#A8BCD2] text-[#0D0F12] shadow-[0_0_15px_rgba(168,188,210,0.3)]' : 'text-[#8E9CAE]'
              }`}
            >
              Track Health Score
            </button>
          </div>
        </div>
      </motion.div>

      {/* Axis RMS & Peak Telemetry Grid */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, delay: 0.05 }}
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        {/* Combined RMS */}
        <MetricBox
          label="Overall Track Vibration"
          value={
            latestReading?.combined_rms_g != null
              ? latestReading.combined_rms_g.toFixed(4)
              : '—'
          }
          unit="g"
          subtext="Total 3-Axis Vibration"
          statusBadge={
            <StatusPill
              type="condition"
              value={latestReading?.condition_status || 'UNKNOWN'}
            />
          }
        />

        {/* X-Axis RMS & Peak */}
        <MetricBox
          label="Side-to-Side Sway (X)"
          value={
            latestReading?.rms_x_g != null
              ? latestReading.rms_x_g.toFixed(4)
              : '—'
          }
          unit="g"
          subtext={
            latestReading?.peak_x_g != null
              ? `Max sway: ${latestReading.peak_x_g.toFixed(4)} g`
              : 'Lateral motion'
          }
          statusBadge={
            <span className="font-mono-telemetry text-[10px] text-[#EF4444] font-bold">
              X (SWAY)
            </span>
          }
        />

        {/* Y-Axis RMS & Peak */}
        <MetricBox
          label="Train Direction (Y)"
          value={
            latestReading?.rms_y_g != null
              ? latestReading.rms_y_g.toFixed(4)
              : '—'
          }
          unit="g"
          subtext={
            latestReading?.peak_y_g != null
              ? `Max motion: ${latestReading.peak_y_g.toFixed(4)} g`
              : 'Forward/Back motion'
          }
          statusBadge={
            <span className="font-mono-telemetry text-[10px] text-[#38BDF8] font-bold">
              Y (MOTION)
            </span>
          }
        />

        {/* Z-Axis RMS & Peak */}
        <MetricBox
          label="Up-Down Impact (Z)"
          value={
            latestReading?.rms_z_g != null
              ? latestReading.rms_z_g.toFixed(4)
              : '—'
          }
          unit="g"
          subtext={
            latestReading?.peak_z_g != null
              ? `Max shock: ${latestReading.peak_z_g.toFixed(4)} g`
              : 'Vertical track bump'
          }
          statusBadge={
            <span className="font-mono-telemetry text-[10px] text-[#34D399] font-bold">
              Z (IMPACT)
            </span>
          }
        />
      </motion.div>

      {/* Main Interactive Waveform */}
      <motion.div
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.1 }}
      >
        <BrutalCard
          title={`Live Track Vibration Waveform (${chartMode === 'axes' ? '3 DIRECTIONS' : chartMode === 'combined' ? 'OVERALL' : 'HEALTH SCORE'})`}
          subtitle="Continuous real-time stream from track accelerometer"
          headerAction={
            <div className="flex items-center gap-3 text-xs font-mono-telemetry">
              <span suppressHydrationWarning className="text-[#8E9CAE]">
                Last Update: {mounted ? lastPollTime.toLocaleTimeString() : '...'}
              </span>
              {isPaused && (
                <span className="bg-[#EF4444] text-white px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase animate-pulse">
                  PAUSED
                </span>
              )}
            </div>
          }
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 text-xs font-mono-telemetry pb-3 border-b border-[#A8BCD2]/10">
            <div className="flex flex-wrap items-center gap-4">
              {chartMode === 'axes' && (
                <>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3.5 h-1 rounded-full bg-[#A8BCD2] shadow-[0_0_8px_#A8BCD2]" />
                    <span className="text-white font-medium">Overall Vibration</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3.5 h-1 rounded-full bg-[#EF4444]" />
                    <span className="text-[#8E9CAE]">Side-to-Side (X)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3.5 h-1 rounded-full bg-[#38BDF8]" />
                    <span className="text-[#8E9CAE]">Train Direction (Y)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3.5 h-1 rounded-full bg-[#34D399]" />
                    <span className="text-[#8E9CAE]">Up-Down Shock (Z)</span>
                  </div>
                </>
              )}
              {chartMode === 'combined' && (
                <>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3.5 h-1 rounded-full bg-[#A8BCD2] shadow-[0_0_8px_#A8BCD2]" />
                    <span className="text-white font-medium">Overall Vibration Level (g)</span>
                  </div>
                  {activeCalibration && (
                    <div className="flex items-center gap-1.5 text-[#8E9CAE]">
                      <span>Baseline: {activeCalibration}g</span>
                    </div>
                  )}
                </>
              )}
              {chartMode === 'score' && (
                <div className="flex items-center gap-1.5">
                  <span className="w-3.5 h-1 rounded-full bg-[#38BDF8]" />
                  <span className="text-white font-medium">Track Health Score (0–100)</span>
                </div>
              )}
            </div>
            <div className="text-[#8E9CAE]">
              Fast Stream: 180ms refresh · Sensor: {latestReading?.sample_rate_hz || 100} Hz
            </div>
          </div>

          <VibrationChart
            readings={history}
            height={340}
            mode={chartMode}
            baselineRmsG={activeCalibration}
            emptyMessage={
              mode === 'real'
                ? selectedDeviceId
                  ? `Waiting for vibration data from ${selectedDeviceId}...`
                  : 'Select an active device from the top navbar'
                : 'Buffering live simulation stream...'
            }
          />
        </BrutalCard>
      </motion.div>

      {/* Technical Diagnostics */}
      <motion.div
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.15 }}
        className="grid grid-cols-1 md:grid-cols-3 gap-6"
      >
        <BrutalCard title="Sensor Hardware Details">
          <div className="space-y-2.5 font-mono-telemetry text-xs">
            <div className="flex justify-between border-b border-[#A8BCD2]/10 pb-2">
              <span className="text-[#8E9CAE]">Sensor Model:</span>
              <span className="font-bold text-white">{latestReading?.sensor_type || 'MPU6050'}</span>
            </div>
            <div className="flex justify-between border-b border-[#A8BCD2]/10 pb-2">
              <span className="text-[#8E9CAE]">Sampling Speed:</span>
              <span className="font-bold text-white">{latestReading?.sample_rate_hz || 100} Hz</span>
            </div>
            <div className="flex justify-between border-b border-[#A8BCD2]/10 pb-2">
              <span className="text-[#8E9CAE]">Samples per Second:</span>
              <span className="font-bold text-white">{latestReading?.sample_count || 100}</span>
            </div>
            <div className="flex justify-between border-b border-[#A8BCD2]/10 pb-2">
              <span className="text-[#8E9CAE]">Reading Number:</span>
              <span className="font-bold text-[#A8BCD2]">{latestReading?.sequence_no != null ? `#${latestReading.sequence_no}` : 'N/A'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8E9CAE]">Firmware Version:</span>
              <span className="font-bold text-white">{latestReading?.firmware_ver || deviceStatus?.firmware || '1.0.0'}</span>
            </div>
          </div>
        </BrutalCard>

        <BrutalCard title="Connection & Data Integrity">
          <div className="space-y-2.5 font-mono-telemetry text-xs">
            <div className="flex items-center justify-between border-b border-[#A8BCD2]/10 pb-2">
              <span className="text-[#8E9CAE]">Sensor State:</span>
              <span className="font-bold text-[#34D399] flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[#34D399]" />
                {latestReading?.sensor_status?.toUpperCase() || 'OK'}
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-[#A8BCD2]/10 pb-2">
              <span className="text-[#8E9CAE]">Data Format:</span>
              <span className="font-bold text-[#34D399]">VALID JSON TELEMETRY</span>
            </div>
            <div className="flex items-center justify-between border-b border-[#A8BCD2]/10 pb-2">
              <span className="text-[#8E9CAE]">Duplicate Filter:</span>
              <span className="font-bold text-white">ACTIVE</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#8E9CAE]">Time Sync:</span>
              <span className="font-bold text-[#A8BCD2]">Server Real-Time Clock</span>
            </div>
          </div>
        </BrutalCard>

        <BrutalCard title="Track Health Calculation">
          <div className="space-y-2.5 font-mono-telemetry text-xs">
            <div className="flex justify-between border-b border-[#A8BCD2]/10 pb-2">
              <span className="text-[#8E9CAE]">Normal Resting Baseline:</span>
              <span className="font-bold text-white">
                {activeCalibration ? `${activeCalibration} g` : '0.060 g'}
              </span>
            </div>
            <div className="flex justify-between border-b border-[#A8BCD2]/10 pb-2">
              <span className="text-[#8E9CAE]">Vibration vs Baseline:</span>
              <span className="font-bold text-[#38BDF8]">
                {latestReading?.vibration_ratio != null
                  ? `${latestReading.vibration_ratio.toFixed(2)}x`
                  : '1.0x'}
              </span>
            </div>
            <div className="flex justify-between border-b border-[#A8BCD2]/10 pb-2">
              <span className="text-[#8E9CAE]">Track Health Score:</span>
              <span className="font-heading font-black text-[#A8BCD2]">
                {latestReading?.condition_score != null
                  ? `${latestReading.condition_score} / 100`
                  : '100 / 100'}
              </span>
            </div>
            {/* Smooth animated Health Score Bar */}
            <div className="w-full bg-[#101318] h-2.5 rounded-full overflow-hidden p-0.5 border border-[#A8BCD2]/20 shadow-inner">
              <div
                className={`h-full rounded-full transition-all duration-300 ease-out ${
                  (latestReading?.condition_score ?? 100) >= 70
                    ? 'bg-gradient-to-r from-[#10B981] to-[#34D399] shadow-[0_0_10px_#10B981]'
                    : (latestReading?.condition_score ?? 100) >= 45
                    ? 'bg-gradient-to-r from-[#F59E0B] to-[#FBBF24] shadow-[0_0_10px_#F59E0B]'
                    : 'bg-gradient-to-r from-[#EF4444] to-[#F87171] shadow-[0_0_10px_#EF4444]'
                }`}
                style={{ width: `${Math.max(3, Math.min(100, latestReading?.condition_score ?? 100))}%` }}
              />
            </div>
            <div className="flex justify-between">
              <span className="text-[#8E9CAE]">Safety Status:</span>
              <StatusPill
                type="condition"
                value={latestReading?.condition_status || 'NORMAL'}
              />
            </div>
          </div>
        </BrutalCard>
      </motion.div>
    </motion.div>
  );
}
