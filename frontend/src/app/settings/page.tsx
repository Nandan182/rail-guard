'use client';

import React, { useState, useEffect } from 'react';
import { useMode } from '@/context/ModeContext';
import { api } from '@/lib/api';
import { AppSettings } from '@/types';
import BrutalCard from '@/components/ui/BrutalCard';
import { motion } from 'motion/react';
import {
  Save,
  ShieldAlert,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';

export default function SettingsDocsPage() {
  const { mode, adminKey, setIsKeyModalOpen } = useMode();

  const [settings, setSettings] = useState<AppSettings>({
    critical_ratio: 2.0,
    warn_ratio: 1.5,
    baseline_floor_g: 0.001,
    fresh_s: 10,
    stale_s: 30,
    offline_s: 60,
    cooldown_s: 30,
    persist_windows: 3,
    retention_days: 30,
    cal_windows: 30,
  });

  const [isLoading, setIsLoading] = useState(false);
  const [saveStatus, setSaveStatus] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<string | null>(null);

  const loadSettings = async () => {
    if (!adminKey) return;
    setIsLoading(true);
    try {
      const res = await api.settings.get();
      if (res.settings) {
        setSettings(res.settings);
      }
    } catch (err: any) {
      console.error('Failed to load settings:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadSettings();
  }, [adminKey]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminKey) {
      setIsKeyModalOpen(true);
      return;
    }

    setIsLoading(true);
    setSaveStatus(null);
    setErrorStatus(null);

    try {
      const res = await api.settings.update(settings);
      if (res.settings) {
        setSettings(res.settings);
      }
      setSaveStatus('System thresholds saved and applied to database runtime.');
      setTimeout(() => setSaveStatus(null), 4000);
    } catch (err: any) {
      setErrorStatus(err.message || 'Failed to update configuration');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3 }}
      className="space-y-6"
    >
      {/* Title */}
      <motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        className="border-b border-[#A8BCD2]/15 pb-4"
      >
        <h1 className="text-xl md:text-2xl font-heading font-extrabold tracking-tight text-white flex items-center gap-2">
          <span>System Parameters, API Contracts & Documentation</span>
          <Sparkles className="w-5 h-5 text-[#A8BCD2]" />
        </h1>
        <p className="text-xs text-[#8E9CAE] font-mono-telemetry mt-1">
          Authoritative scoring parameters, ingestion timeouts, network curl specifications, and engineering safety boundaries.
        </p>
      </motion.div>

      {/* Safety Notice */}
      <motion.div
        initial={{ opacity: 0, y: 5 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, delay: 0.05 }}
        className="p-4 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/35 flex items-start gap-3.5 backdrop-blur-md"
      >
        <ShieldAlert className="w-5 h-5 text-[#F87171] shrink-0 mt-0.5" />
        <div className="text-xs space-y-1 text-[#F87171]">
          <div className="font-heading font-bold uppercase tracking-wider text-white">
            Educational Disclaimer & Railway Structural Safety Scope
          </div>
          <p className="leading-relaxed">
            RailGuard is an <strong>educational engineering prototype</strong>. High-frequency vibration telemetry from an MPU6050 accelerometer measures structural oscillation amplitudes relative to an established baseline. It <strong>CANNOT</strong> certify track safety, guarantee the absence of internal rail cracks, or substitute for certified railway non-destructive testing (ultrasonic rail inspection, eddy current, or track geometry cars).
          </p>
        </div>
      </motion.div>

      {/* Grid: Configurable Thresholds & Scoring Formula */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, delay: 0.1 }}
        className="grid grid-cols-1 lg:grid-cols-2 gap-6"
      >
        <BrutalCard
          title="Runtime Scoring & Freshness Thresholds"
          subtitle="Modifies backend app_config database table"
        >
          <form onSubmit={handleSave} className="space-y-4 font-mono-telemetry text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-heading font-semibold uppercase text-[#8E9CAE] mb-1">
                  Critical Anomaly Ratio
                </label>
                <input
                  type="number"
                  step="0.05"
                  min="1.05"
                  max="10"
                  value={settings.critical_ratio}
                  onChange={(e) =>
                    setSettings({ ...settings, critical_ratio: parseFloat(e.target.value) || 2.0 })
                  }
                  className="w-full bg-[#13161B] border border-[#A8BCD2]/25 rounded-lg p-2.5 text-xs font-bold text-white focus:outline-none focus:border-[#A8BCD2]"
                />
                <span className="text-[10px] text-[#5A6676] mt-1 block">
                  Ratio ≥ this generates Score = 0
                </span>
              </div>

              <div>
                <label className="block text-[11px] font-heading font-semibold uppercase text-[#8E9CAE] mb-1">
                  Warning Anomaly Ratio
                </label>
                <input
                  type="number"
                  step="0.05"
                  min="1.0"
                  max="10"
                  value={settings.warn_ratio}
                  onChange={(e) =>
                    setSettings({ ...settings, warn_ratio: parseFloat(e.target.value) || 1.5 })
                  }
                  className="w-full bg-[#13161B] border border-[#A8BCD2]/25 rounded-lg p-2.5 text-xs font-bold text-white focus:outline-none focus:border-[#A8BCD2]"
                />
                <span className="text-[10px] text-[#5A6676] mt-1 block">
                  Ratio ≥ this triggers WARNING status
                </span>
              </div>

              <div>
                <label className="block text-[11px] font-heading font-semibold uppercase text-[#8E9CAE] mb-1">
                  Baseline Floor (g)
                </label>
                <input
                  type="number"
                  step="0.0001"
                  min="0.0001"
                  max="0.1"
                  value={settings.baseline_floor_g}
                  onChange={(e) =>
                    setSettings({ ...settings, baseline_floor_g: parseFloat(e.target.value) || 0.001 })
                  }
                  className="w-full bg-[#13161B] border border-[#A8BCD2]/25 rounded-lg p-2.5 text-xs font-bold text-white focus:outline-none focus:border-[#A8BCD2]"
                />
                <span className="text-[10px] text-[#5A6676] mt-1 block">
                  Prevents divide-by-zero on micro-baselines
                </span>
              </div>

              <div>
                <label className="block text-[11px] font-heading font-semibold uppercase text-[#8E9CAE] mb-1">
                  Packet Freshness (Seconds)
                </label>
                <input
                  type="number"
                  min="2"
                  max="60"
                  value={settings.fresh_s}
                  onChange={(e) =>
                    setSettings({ ...settings, fresh_s: parseInt(e.target.value) || 10 })
                  }
                  className="w-full bg-[#13161B] border border-[#A8BCD2]/25 rounded-lg p-2.5 text-xs font-bold text-white focus:outline-none focus:border-[#A8BCD2]"
                />
                <span className="text-[10px] text-[#5A6676] mt-1 block">
                  Window within this is ONLINE_RECEIVING
                </span>
              </div>

              <div>
                <label className="block text-[11px] font-heading font-semibold uppercase text-[#8E9CAE] mb-1">
                  Stale Data Timeout (Seconds)
                </label>
                <input
                  type="number"
                  min="5"
                  max="300"
                  value={settings.stale_s}
                  onChange={(e) =>
                    setSettings({ ...settings, stale_s: parseInt(e.target.value) || 30 })
                  }
                  className="w-full bg-[#13161B] border border-[#A8BCD2]/25 rounded-lg p-2.5 text-xs font-bold text-white focus:outline-none focus:border-[#A8BCD2]"
                />
                <span className="text-[10px] text-[#5A6676] mt-1 block">
                  Triggers STALE DATA condition
                </span>
              </div>

              <div>
                <label className="block text-[11px] font-heading font-semibold uppercase text-[#8E9CAE] mb-1">
                  Alert Cooldown Window (Seconds)
                </label>
                <input
                  type="number"
                  min="5"
                  max="3600"
                  value={settings.cooldown_s}
                  onChange={(e) =>
                    setSettings({ ...settings, cooldown_s: parseInt(e.target.value) || 30 })
                  }
                  className="w-full bg-[#13161B] border border-[#A8BCD2]/25 rounded-lg p-2.5 text-xs font-bold text-white focus:outline-none focus:border-[#A8BCD2]"
                />
                <span className="text-[10px] text-[#5A6676] mt-1 block">
                  Suppresses identical alert spam
                </span>
              </div>
            </div>

            {saveStatus && (
              <div className="p-3 rounded-lg bg-[#10B981]/15 border border-[#10B981]/30 text-[#34D399] text-xs font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" />
                <span>{saveStatus}</span>
              </div>
            )}

            {errorStatus && (
              <div className="p-3 rounded-lg bg-[#EF4444]/15 border border-[#EF4444]/40 text-[#F87171] text-xs font-bold">
                {errorStatus}
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#A8BCD2]/15">
              <button
                type="button"
                onClick={loadSettings}
                className="cinematic-button text-xs cursor-pointer"
              >
                Reload
              </button>
              <motion.button
                type="submit"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.97 }}
                disabled={isLoading}
                className="cinematic-button-primary text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isLoading ? 'Saving...' : 'Save Configuration'}</span>
              </motion.button>
            </div>
          </form>
        </BrutalCard>

        {/* Health Score Calculation */}
        <BrutalCard title="How Track Health is Calculated">
          <div className="space-y-3.5 font-mono-telemetry text-xs leading-relaxed text-[#8E9CAE]">
            <p>
              The system calculates the Track Health Score (0 to 100%) in 3 clear steps:
            </p>

            <div className="p-3.5 rounded-xl bg-[#0D0F12] text-white border border-[#A8BCD2]/20 space-y-1.5 text-[11px] shadow-inner">
              <div className="text-[#34D399] font-bold">// Step 1: Calculate Total 3-Axis Track Vibration (g)</div>
              <div>Total Vibration = √(X² + Y² + Z²)</div>
              <div className="text-[#34D399] font-bold mt-2">// Step 2: Compare against Normal Resting Track Baseline</div>
              <div>Vibration Ratio = Current Vibration / Normal Baseline</div>
              <div className="text-[#34D399] font-bold mt-2">// Step 3: Health Score (100% = Safe, 0% = Danger)</div>
              <div>Track Health Score = 100% when normal, drops below 50% on severe impact</div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#13161B] border border-[#A8BCD2]/15 space-y-1">
              <div className="font-heading font-bold text-xs uppercase text-white">Calculation Example</div>
              <div className="text-[11px] text-[#8E9CAE]">
                • Sensor Readings: X=0.012g, Y=0.018g, Z=0.009g
                <br />
                • Total Vibration: √(0.012² + 0.018² + 0.009²) = <strong className="text-white">0.0234 g</strong>
                <br />
                • Normal Baseline: <strong className="text-white">0.0150 g</strong> (1.56x above normal)
                <br />
                • Calculated Health Score: <strong className="text-[#A8BCD2]">44% / 100</strong>
                <br />
                • Safety Status: <strong className="text-[#FBBF24]">WARNING</strong> (Train passing / mild bump)
              </div>
            </div>
          </div>
        </BrutalCard>
      </motion.div>

      {/* Backend API Ingestion Contract & Curl Reference */}
      <motion.div
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.15 }}
      >
        <BrutalCard title="Backend API Ingestion Contract & Curl Reference">
          <div className="space-y-4 font-mono-telemetry text-xs">
            <p className="text-[#8E9CAE]">
              Verify device ingestion and health status using the command-line <code className="bg-[#13161B] text-[#A8BCD2] px-1.5 py-0.5 rounded border border-[#A8BCD2]/20">curl</code> tool:
            </p>

            <div className="space-y-3">
              <div>
                <div className="font-heading font-bold text-white uppercase mb-1.5">
                  1. Post Device Telemetry (Bearer Device Token Authentication)
                </div>
                <pre className="p-4 rounded-xl bg-[#0D0F12] text-[#34D399] border border-[#A8BCD2]/20 overflow-x-auto text-[11px] leading-relaxed shadow-inner">
{`curl -X POST http://localhost:3000/api/v1/readings \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer $DEVICE_TOKEN" \\
  -d '{
    "deviceId": "RG-ESP-001",
    "sensorType": "MPU6050",
    "rmsXG": 0.012,
    "rmsYG": 0.018,
    "rmsZG": 0.009,
    "peakXG": 0.035,
    "peakYG": 0.041,
    "peakZG": 0.028,
    "sampleRateHz": 100,
    "sampleCount": 100,
    "firmwareVersion": "1.0.0",
    "sensorStatus": "ok",
    "source": "real"
  }'`}
                </pre>
              </div>

              <div>
                <div className="font-heading font-bold text-white uppercase mb-1.5">
                  2. Backend Health Verification (Public Endpoint)
                </div>
                <pre className="p-3.5 rounded-xl bg-[#0D0F12] text-[#34D399] border border-[#A8BCD2]/20 overflow-x-auto text-[11px] shadow-inner">
{`curl http://localhost:3000/api/v1/health`}
                </pre>
              </div>
            </div>
          </div>
        </BrutalCard>
      </motion.div>
    </motion.div>
  );
}
