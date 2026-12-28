'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useMode } from '@/context/ModeContext';
import { api } from '@/lib/api';
import { Reading, DeviceStatusInfo, Alert } from '@/types';
import BrutalCard from '@/components/ui/BrutalCard';
import MetricBox from '@/components/ui/MetricBox';
import StatusPill from '@/components/ui/StatusPill';
import VibrationChart from '@/components/ui/VibrationChart';
import ModeToggle from '@/components/ui/ModeToggle';
import { motion } from 'motion/react';
import {
  Activity,
  ArrowRight,
  ShieldCheck,
  Sparkles,
  Radio,
  Cpu,
} from 'lucide-react';
import Link from 'next/link';

export default function DashboardPage() {
  const { mode, selectedDeviceId, devices, adminKey } = useMode();

  const [latestReading, setLatestReading] = useState<Reading | null>(null);
  const [history, setHistory] = useState<Reading[]>([]);
  const [deviceStatus, setDeviceStatus] = useState<DeviceStatusInfo | null>(null);
  const [recentAlerts, setRecentAlerts] = useState<Alert[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [lastRefreshed, setLastRefreshed] = useState<Date>(new Date());
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const inFlightRef = useRef(false);

  // Fast telemetry fetch (every 200ms - 5 Hz)
  const fetchData = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;

    try {
      if (mode === 'demo') {
        const [latestRes, histRes] = await Promise.all([
          api.demo.latest(),
          api.demo.history(60),
        ]);
        setLatestReading(latestRes.reading);
        setHistory(histRes.items);
      } else {
        // Real mode
        if (selectedDeviceId && adminKey) {
          const [latestRes, histRes] = await Promise.all([
            api.devices.latest(selectedDeviceId).catch(() => null),
            api.devices.history(selectedDeviceId, { limit: 60 }).catch(() => null),
          ]);

          if (latestRes?.reading) setLatestReading(latestRes.reading);
          else setLatestReading(null);

          if (histRes?.items) {
            const rawItems = histRes.items;
            if (rawItems.length > 0) {
              const latestTs = rawItems[rawItems.length - 1].ts;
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
      setLastRefreshed(new Date());
    } catch (err) {
      console.error('Dashboard poll error:', err);
    } finally {
      inFlightRef.current = false;
      setIsLoading(false);
    }
  }, [mode, selectedDeviceId, adminKey]);

  // Slower background metadata fetch (every 2.5s)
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
        const [statusRes, alertRes] = await Promise.all([
          api.devices.status(selectedDeviceId).catch(() => null),
          api.alerts.list({ deviceId: selectedDeviceId, limit: 5 }).catch(() => null),
        ]);
        if (statusRes) setDeviceStatus(statusRes);
        if (alertRes) setRecentAlerts(alertRes.alerts || []);
      } catch (err) {
        console.error('Dashboard metadata poll error:', err);
      }
    } else {
      setDeviceStatus(null);
    }
  }, [mode, selectedDeviceId, adminKey]);

  useEffect(() => {
    fetchMetadata();
    const metaTimer = setInterval(fetchMetadata, 2500);
    return () => clearInterval(metaTimer);
  }, [fetchMetadata]);

  useEffect(() => {
    fetchData();
    const intervalTime = mode === 'demo' ? 500 : 200; // Fast 5 Hz telemetry polling
    const timer = setInterval(fetchData, intervalTime);
    return () => clearInterval(timer);
  }, [fetchData, mode]);

  // Summary counts for devices in real mode
  const onlineCount = devices.filter((d) => d.online && !d.deactivated).length;
  const staleCount = devices.filter(
    (d) =>
      !d.online &&
      d.lastSeen &&
      Date.now() - d.lastSeen <= 30000 &&
      !d.deactivated
  ).length;
  const offlineCount = devices.filter((d) => !d.online && !d.deactivated).length - staleCount;

  // Signal condition evaluation
  const isHealthy = latestReading?.condition_status === 'NORMAL';
  const isWarning = latestReading?.condition_status === 'WARNING';
  const isCritical = latestReading?.condition_status === 'CRITICAL';

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3 }}
      className="space-y-6"
    >
      {/* Cinematic 3D Hero Mode Switch Banner */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className={`p-4 md:p-6 rounded-2xl border transition-all duration-300 backdrop-blur-xl flex flex-wrap items-center justify-between gap-5 ${
          mode === 'real'
            ? 'bg-gradient-to-r from-[#10B981]/15 via-[#1B1E23]/95 to-[#13161B] border-[#10B981]/40 shadow-[0_8px_30px_rgba(16,185,129,0.18)]'
            : 'bg-gradient-to-r from-[#8B5CF6]/15 via-[#1B1E23]/95 to-[#13161B] border-[#8B5CF6]/40 shadow-[0_8px_30px_rgba(139,92,246,0.18)]'
        }`}
      >
        <div className="flex items-center gap-4">
          <div
            className={`w-4 h-4 rounded-full ${
              mode === 'real'
                ? 'bg-[#10B981] shadow-[0_0_15px_#10B981] animate-pulse'
                : 'bg-[#8B5CF6] shadow-[0_0_15px_#8B5CF6]'
            }`}
          />
          <div>
            <div className="font-heading font-bold text-base md:text-lg text-white tracking-tight flex items-center gap-2">
              <span>
                {mode === 'real'
                  ? 'Real Track Hardware Connected'
                  : 'Demo Simulation Mode'}
              </span>
              <Sparkles className="w-4 h-4 text-[#A8BCD2]" />
            </div>
            <div className="text-xs text-[#8E9CAE] font-mono-telemetry mt-1">
              {mode === 'real'
                ? selectedDeviceId
                  ? `Receiving live vibration data over Wi-Fi from Track Sensor [${selectedDeviceId}].`
                  : 'Please select a registered track sensor to view live data.'
                : 'Displaying simulated train vibration signals for demonstration.'}
            </div>
          </div>
        </div>

        {/* Dedicated Prominent Interactive Mode Switcher */}
        <div className="flex items-center gap-3">
          <ModeToggle size="md" showDetails={false} />
          <StatusPill type="mode" value={mode} />
        </div>
      </motion.div>

      {/* Top Metric Readouts */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, delay: 0.05 }}
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        {/* Device Registration & Connection */}
        {mode === 'real' ? (
          <MetricBox
            label="Track Sensors"
            value={devices.length}
            unit="Nodes"
            subtext={
              <span>
                ONLINE: <strong className="text-[#34D399]">{onlineCount}</strong> | STALE:{' '}
                <strong className="text-[#FBBF24]">{Math.max(0, staleCount)}</strong> | OFFLINE:{' '}
                <strong className="text-[#F87171]">{Math.max(0, offlineCount)}</strong>
              </span>
            }
            statusBadge={
              <StatusPill
                type="connection"
                value={deviceStatus?.connectionStatus || 'OFFLINE'}
              />
            }
          />
        ) : (
          <MetricBox
            label="Track Sensors"
            value="1"
            unit="Sim"
            subtext="Simulated test sensor stream"
            statusBadge={<StatusPill type="connection" value="ONLINE_RECEIVING" />}
          />
        )}

        {/* Latest Combined Vibration RMS */}
        <MetricBox
          label="Track Vibration"
          value={
            latestReading?.combined_rms_g != null
              ? latestReading.combined_rms_g.toFixed(4)
              : '—'
          }
          unit="g"
          subtext={
            latestReading?.vibration_ratio != null
              ? `${(latestReading.vibration_ratio).toFixed(1)}x Normal Level`
              : 'Total 3-Axis vibration'
          }
          highlight={isCritical ? 'critical' : isWarning ? 'warning' : isHealthy ? 'normal' : 'none'}
          statusBadge={
            latestReading ? (
              <span className="font-mono-telemetry text-[10px] bg-[#242A35] text-[#A8BCD2] px-2 py-0.5 rounded border border-[#A8BCD2]/20">
                3-AXIS
              </span>
            ) : undefined
          }
        />

        {/* Track Health Score with Animated Progress Bar */}
        <MetricBox
          label="Track Health Score"
          value={
            latestReading?.condition_score != null
              ? latestReading.condition_score
              : '—'
          }
          unit="/100"
          subtext="100% = Safe, <50% = Hazard"
          progress={{ value: latestReading?.condition_score ?? 100 }}
          highlight={isCritical ? 'critical' : isWarning ? 'warning' : isHealthy ? 'normal' : 'none'}
          statusBadge={
            <StatusPill
              type="condition"
              value={latestReading?.condition_status || 'UNKNOWN'}
            />
          }
        />

        {/* Telemetry Freshness & Receipt Time */}
        <MetricBox
          label="Last Reading"
          value={
            latestReading?.ts ? (
              <span suppressHydrationWarning>
                {mounted ? new Date(latestReading.ts).toLocaleTimeString() : '...'}
              </span>
            ) : (
              '—'
            )
          }
          unit="LIVE"
          subtext={
            latestReading?.ts
              ? `${Math.max(0, Math.round((Date.now() - latestReading.ts) / 1000))}s ago`
              : 'Waiting for sensor...'
          }
          statusBadge={
            <span className="text-[10px] font-mono-telemetry font-bold text-[#8E9CAE]">
              REAL-TIME (5 Hz)
            </span>
          }
        />
      </motion.div>

      {/* Main Signal Chart Card */}
      <motion.div
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.1 }}
      >
        <BrutalCard
          title="Live Track Vibration Graph"
          subtitle="Real-time vibration readings from track accelerometer"
          headerAction={
            <div className="flex items-center gap-3">
              <span
                suppressHydrationWarning
                className="text-[11px] font-mono-telemetry text-[#8E9CAE] hidden sm:inline"
              >
                Refreshed: {mounted ? lastRefreshed.toLocaleTimeString() : '...'}
              </span>
              <Link
                href="/live"
                className="cinematic-button py-1 px-3 text-xs flex items-center gap-1.5"
              >
                <span>Live View</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          }
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 text-xs font-mono-telemetry pb-3 border-b border-[#A8BCD2]/10">
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-1.5">
                <span className="w-3.5 h-1 rounded-full bg-[#A8BCD2] shadow-[0_0_8px_#A8BCD2]" />
                <span className="text-[#F1F5F9] font-medium">Track Vibration (g)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3.5 h-0.5 bg-[#F59E0B] border-t border-dashed" />
                <span className="text-[#8E9CAE]">Warning Limit (1.5x)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3.5 h-0.5 bg-[#EF4444] border-t border-dashed" />
                <span className="text-[#8E9CAE]">Danger Limit (2.0x)</span>
              </div>
            </div>
            <div className="text-[#8E9CAE]">
              History: <span className="text-[#F1F5F9]">{history.length}</span> readings
            </div>
          </div>

          <VibrationChart
            readings={history}
            height={320}
            mode="combined"
            baselineRmsG={
              mode === 'demo'
                ? 0.015
                : latestReading?.vibration_ratio && latestReading?.combined_rms_g
                ? latestReading.combined_rms_g / latestReading.vibration_ratio
                : null
            }
            emptyMessage={
              mode === 'real'
                ? selectedDeviceId
                  ? `Waiting for vibration data from ${selectedDeviceId}...`
                  : 'No device selected. Please choose a track sensor from the top bar.'
                : 'Loading demo simulation stream...'
            }
          />
        </BrutalCard>
      </motion.div>

      {/* Lower Row: Signal Quality Diagnostic & Recent Alerts */}
      <motion.div
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.15 }}
        className="grid grid-cols-1 lg:grid-cols-2 gap-6"
      >
        {/* Sensor & Track Health Diagnostics */}
        <BrutalCard title="Sensor & Track Health Status">
          <div className="space-y-3 font-mono-telemetry text-xs">
            <div className="flex items-center justify-between p-3 rounded-lg bg-[#13161B] border border-[#A8BCD2]/15">
              <span className="text-[#8E9CAE] font-medium">SENSOR STATUS:</span>
              <span
                className={`font-heading font-bold ${
                  latestReading?.sensor_status === 'ok'
                    ? 'text-[#34D399]'
                    : latestReading
                    ? 'text-[#F87171]'
                    : 'text-[#8E9CAE]'
                }`}
              >
                {latestReading?.sensor_status?.toUpperCase() || 'CONNECTING...'}
              </span>
            </div>

            <div className="flex items-center justify-between p-3 rounded-lg bg-[#13161B] border border-[#A8BCD2]/15">
              <span className="text-[#8E9CAE] font-medium">GRAVITY OFFSET:</span>
              <span className="text-[#F1F5F9]">
                REMOVED (Zero-calibrated at rest)
              </span>
            </div>

            <div className="flex items-center justify-between p-3 rounded-lg bg-[#13161B] border border-[#A8BCD2]/15">
              <span className="text-[#8E9CAE] font-medium">SAMPLING RATE:</span>
              <span className="text-[#F1F5F9]">
                {latestReading?.sample_rate_hz || 100} Hz (100 samples/sec)
              </span>
            </div>

            <div className="flex items-center justify-between p-3 rounded-lg bg-[#13161B] border border-[#A8BCD2]/15">
              <span className="text-[#8E9CAE] font-medium">RESTING BASELINE:</span>
              <span className="font-bold text-[#A8BCD2]">
                {latestReading?.calibration_id
                  ? `Active Baseline #${latestReading.calibration_id}`
                  : mode === 'demo'
                  ? 'Reference Baseline (0.015g)'
                  : 'Calibrated (0.060g)'}
              </span>
            </div>

            <div className="p-4 rounded-xl bg-gradient-to-r from-[#2457FF]/10 to-[#13161B] border border-[#2457FF]/30 text-[#F1F5F9] mt-3">
              <div className="font-heading font-bold uppercase text-[11px] text-[#93C5FD] mb-1">
                Track Safety Evaluation
              </div>
              <p className="text-xs text-[#8E9CAE] leading-relaxed">
                {isHealthy &&
                  'Track vibration is completely normal. No abnormal train impact, track fault, or excessive vibration detected.'}
                {isWarning &&
                  'Notice: Elevated vibration detected. Possible train passing or slight track bump.'}
                {isCritical &&
                  'CRITICAL ALERT: Severe track vibration detected! Possible track fault, misalignment, or sudden impact! Buzzer activated!'}
                {!latestReading &&
                  'Waiting for live sensor data. Ensure the ESP8266 node is connected to Wi-Fi.'}
              </p>
            </div>
          </div>
        </BrutalCard>

        {/* Significant Alerts & Events */}
        <BrutalCard
          title="Recent Safety Alerts"
          headerAction={
            <Link
              href="/alerts"
              className="text-xs font-heading font-semibold text-[#A8BCD2] hover:text-white transition-colors"
            >
              View All
            </Link>
          }
        >
          {recentAlerts.length === 0 ? (
            <div className="p-8 text-center text-[#8E9CAE] font-mono-telemetry text-xs rounded-xl border border-dashed border-[#A8BCD2]/20">
              No safety alerts recorded. Track condition is safe and normal.
            </div>
          ) : (
            <div className="space-y-2.5">
              {recentAlerts.slice(0, 4).map((a) => (
                <div
                  key={a.id}
                  className="p-3 rounded-xl border border-[#A8BCD2]/15 bg-[#13161B] flex items-start justify-between gap-3 text-xs font-mono-telemetry hover:border-[#A8BCD2]/30 transition-colors"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <StatusPill type="severity" value={a.severity} />
                      <span className="font-bold text-[#F1F5F9] truncate">{a.message}</span>
                    </div>
                    <div
                      suppressHydrationWarning
                      className="text-[11px] text-[#8E9CAE]"
                    >
                      {mounted ? new Date(a.ts).toLocaleString() : ''} · Unit: {a.device_id}
                    </div>
                  </div>
                  <div>
                    {a.acknowledged ? (
                      <span className="text-[10px] text-[#34D399] font-bold px-2 py-0.5 rounded bg-[#10B981]/15 border border-[#10B981]/30">
                        ACK
                      </span>
                    ) : (
                      <span className="text-[10px] text-[#F87171] font-bold animate-pulse px-2 py-0.5 rounded bg-[#EF4444]/20 border border-[#EF4444]/40">
                        OPEN
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </BrutalCard>
      </motion.div>
    </motion.div>
  );
}
