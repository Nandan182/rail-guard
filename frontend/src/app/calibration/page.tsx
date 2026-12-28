'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useMode } from '@/context/ModeContext';
import { api } from '@/lib/api';
import { Calibration, Reading } from '@/types';
import BrutalCard from '@/components/ui/BrutalCard';
import { motion } from 'motion/react';
import {
  Target,
  Play,
  RotateCw,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';

export default function CalibrationPage() {
  const { mode, selectedDeviceId, devices, adminKey, setIsKeyModalOpen } = useMode();

  // Wizard parameters
  const [targetWindows, setTargetWindows] = useState<number>(30);
  const [isCalibrating, setIsCalibrating] = useState(false);
  const [progressCount, setProgressCount] = useState(0);
  const [validSamples, setValidSamples] = useState<number[]>([]);
  const [invalidCount, setInvalidCount] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string>('Ready to start calibration.');

  // Completed result
  const [computedMedian, setComputedMedian] = useState<number | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Active calibration info & historical calibrations
  const [activeCalibration, setActiveCalibration] = useState<Calibration | null>(null);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  // Poller ref for collecting samples
  const cancelRef = useRef(false);

  // Fetch active calibration for current device
  const fetchActiveCal = async () => {
    if (!selectedDeviceId || !adminKey || mode === 'demo') return;
    setIsLoadingHistory(true);
    try {
      const res = await api.devices.get(selectedDeviceId);
      if (res.calibration) {
        setActiveCalibration(res.calibration);
      } else {
        setActiveCalibration(null);
      }
    } catch (err) {
      console.error('Fetch calibration err:', err);
    } finally {
      setIsLoadingHistory(false);
    }
  };

  useEffect(() => {
    fetchActiveCal();
  }, [selectedDeviceId, adminKey, mode]);

  // Calibration collection process
  const startCalibration = async () => {
    if (mode === 'real' && !adminKey) {
      setIsKeyModalOpen(true);
      return;
    }
    if (mode === 'real' && !selectedDeviceId) {
      alert('Please select a registered device first.');
      return;
    }

    if (activeCalibration) {
      if (!confirm(`An active calibration exists for ${selectedDeviceId || 'DEMO'} (${activeCalibration.baseline_rms_g}g). Overwrite with a new baseline?`)) {
        return;
      }
    }

    setIsCalibrating(true);
    setProgressCount(0);
    setValidSamples([]);
    setInvalidCount(0);
    setComputedMedian(null);
    setSaveSuccess(false);
    setSaveError(null);
    cancelRef.current = false;
    setStatusMessage('Initiating baseline collection. Ensure test fixture is completely stationary...');

    const collected: number[] = [];
    let invalid = 0;

    for (let i = 0; i < targetWindows; i++) {
      if (cancelRef.current) {
        setStatusMessage('Calibration cancelled by operator.');
        setIsCalibrating(false);
        return;
      }

      setStatusMessage(`Acquiring window ${i + 1} of ${targetWindows}... Keep rail / test rig stationary.`);

      try {
        let reading: Reading;
        if (mode === 'demo') {
          const res = await api.demo.latest();
          reading = res.reading;
          await new Promise((r) => setTimeout(r, 600));
        } else {
          const res = await api.devices.latest(selectedDeviceId!);
          if (!res.reading) {
            throw new Error('No telemetry reading available from device. Node must be transmitting.');
          }
          reading = res.reading;
          await new Promise((r) => setTimeout(r, 1200));
        }

        // Validate window
        if (
          reading.sensor_status === 'ok' &&
          reading.combined_rms_g != null &&
          reading.combined_rms_g > 0 &&
          Number.isFinite(reading.combined_rms_g)
        ) {
          collected.push(reading.combined_rms_g);
          setValidSamples([...collected]);
        } else {
          invalid++;
          setInvalidCount(invalid);
        }
      } catch (err: any) {
        invalid++;
        setInvalidCount(invalid);
      }

      setProgressCount(i + 1);
    }

    if (collected.length < 5) {
      setSaveError(`Calibration failed: only ${collected.length} valid windows gathered. Minimum 5 valid windows required.`);
      setIsCalibrating(false);
      return;
    }

    // Exact median calculation
    const sorted = [...collected].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const median =
      sorted.length % 2 !== 0
        ? sorted[mid]
        : (sorted[mid - 1] + sorted[mid]) / 2;

    const roundedMedian = Number(median.toFixed(5));
    setComputedMedian(roundedMedian);
    setStatusMessage(`Completed! Calculated baseline median: ${roundedMedian} g. Valid windows: ${collected.length}/${targetWindows}.`);
    setIsCalibrating(false);

    if (mode === 'real' && selectedDeviceId) {
      try {
        await api.devices.calibrate(selectedDeviceId, {
          baselineRmsG: roundedMedian,
          windowCount: targetWindows,
          validWindows: collected.length,
          invalidWindows: invalid,
          note: `Operator calibration (${targetWindows} windows)`,
        });
        setSaveSuccess(true);
        await fetchActiveCal();
      } catch (err: any) {
        setSaveError(`Failed to save calibration to database: ${err.message}`);
      }
    } else {
      setSaveSuccess(true);
    }
  };

  const cancelCalibration = () => {
    cancelRef.current = true;
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3 }}
      className="space-y-6"
    >
      {/* Page Header */}
      <motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        className="border-b border-[#A8BCD2]/15 pb-4"
      >
        <h1 className="text-xl md:text-2xl font-heading font-extrabold tracking-tight text-white flex items-center gap-2">
          <span>Track Sensor Zero Calibration</span>
          <Sparkles className="w-5 h-5 text-[#A8BCD2]" />
        </h1>
        <p className="text-xs text-[#8E9CAE] font-mono-telemetry mt-1">
          Set the zero baseline vibration level when the track is completely still, so train vibrations are accurately measured.
        </p>
      </motion.div>

      {/* Protocol Banner */}
      <motion.div
        initial={{ opacity: 0, y: 5 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, delay: 0.05 }}
        className="p-4 rounded-xl bg-[#1B1E23]/90 border border-[#A8BCD2]/20 flex items-start gap-3.5 backdrop-blur-md"
      >
        <ShieldAlert className="w-5 h-5 text-[#A8BCD2] shrink-0 mt-0.5" />
        <div className="text-xs space-y-1.5 text-[#8E9CAE]">
          <div className="font-heading font-bold text-white uppercase tracking-wider">
            Stationary Baseline Calibration Protocol
          </div>
          <p className="leading-relaxed">
            1. Mount sensor rigidly in its final track fixture.
            <br />
            2. The test rig must be in a clean ambient baseline state (no train movement, no mechanic taps).
            <br />
            3. The calibration engine computes the <strong>statistical median</strong> across 30 valid windows to reject transient outlier spikes.
          </p>
        </div>
      </motion.div>

      {/* Main Wizard */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, delay: 0.1 }}
        className="grid grid-cols-1 lg:grid-cols-3 gap-6"
      >
        <div className="lg:col-span-2 space-y-4">
          <BrutalCard
            title="Baseline Sampling Wizard"
            badge={
              <span className="text-[10px] bg-[#13161B] text-[#A8BCD2] px-2 py-0.5 rounded border border-[#A8BCD2]/20 font-mono-telemetry font-bold">
                TARGET: {mode === 'demo' ? 'DEMO-DEVICE-01' : selectedDeviceId || 'NO UNIT SELECTED'}
              </span>
            }
          >
            <div className="space-y-5 font-mono-telemetry text-xs">
              {/* Window configuration */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-[#13161B] border border-[#A8BCD2]/15">
                <div>
                  <label className="block text-[11px] font-heading font-semibold uppercase text-[#8E9CAE] mb-1.5">
                    Measurement Windows (Count)
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={120}
                    value={targetWindows}
                    disabled={isCalibrating}
                    onChange={(e) => setTargetWindows(Math.max(10, Math.min(120, Number(e.target.value))))}
                    className="w-full bg-[#1B1E23] border border-[#A8BCD2]/25 rounded-lg p-2.5 text-sm font-bold text-white focus:outline-none focus:border-[#A8BCD2]"
                  />
                  <span className="text-[10px] text-[#5A6676] mt-1 block">
                    Default 30 windows (~30s duration)
                  </span>
                </div>

                <div>
                  <label className="block text-[11px] font-heading font-semibold uppercase text-[#8E9CAE] mb-1.5">
                    Ingestion Source Mode
                  </label>
                  <div className="p-2.5 rounded-lg bg-[#1B1E23] border border-[#A8BCD2]/20 text-xs font-bold">
                    {mode === 'real' ? (
                      <span className="text-[#34D399]">● Real ESP8266 Telemetry</span>
                    ) : (
                      <span className="text-[#C4B5FD]">◆ 3D Demo Simulation</span>
                    )}
                  </div>
                  <span className="text-[10px] text-[#5A6676] mt-1 block">
                    {mode === 'real'
                      ? 'Calibration will use authentic received hardware packets.'
                      : 'Simulated baseline for educational preview.'}
                  </span>
                </div>
              </div>

              {/* Progress Bar */}
              <div>
                <div className="flex justify-between text-[11px] font-heading font-semibold text-white mb-1.5">
                  <span>COLLECTION PROGRESS</span>
                  <span className="text-[#A8BCD2]">
                    {progressCount} / {targetWindows} WINDOWS ({Math.round((progressCount / targetWindows) * 100)}%)
                  </span>
                </div>
                <div className="w-full h-3.5 bg-[#13161B] rounded-full border border-[#A8BCD2]/20 overflow-hidden p-0.5">
                  <div
                    className="h-full bg-gradient-to-r from-[#2457FF] via-[#A8BCD2] to-[#38BDF8] rounded-full transition-all duration-300 shadow-[0_0_15px_#A8BCD2]"
                    style={{ width: `${(progressCount / targetWindows) * 100}%` }}
                  />
                </div>
              </div>

              {/* Status Message */}
              <div className="p-3.5 rounded-xl bg-[#13161B] border border-[#A8BCD2]/15 flex items-center justify-between">
                <span className="text-xs text-white font-medium">{statusMessage}</span>
                <span className="text-[11px] text-[#8E9CAE]">
                  Valid: <strong className="text-[#34D399]">{validSamples.length}</strong> | Rejected:{' '}
                  <strong className="text-[#F87171]">{invalidCount}</strong>
                </span>
              </div>

              {/* Result alerts */}
              {saveError && (
                <div className="p-3.5 bg-[#EF4444]/15 border border-[#EF4444]/40 text-[#F87171] rounded-xl text-xs font-bold">
                  {saveError}
                </div>
              )}

              {saveSuccess && computedMedian != null && (
                <div className="p-4 bg-[#10B981]/15 border border-[#10B981]/30 rounded-xl text-[#34D399] space-y-1 shadow-[0_0_20px_rgba(16,185,129,0.15)]">
                  <div className="font-heading font-bold text-sm uppercase flex items-center gap-2">
                    <CheckCircle2 className="w-5 h-5 text-[#34D399]" />
                    Baseline Successfully Calibrated & Stored in Database
                  </div>
                  <div className="text-xs text-[#8E9CAE]">
                    Active Baseline RMS: <strong className="text-white">{computedMedian} g</strong>. Subsequent telemetry
                    readings will compute experimental health scores against this reference.
                  </div>
                </div>
              )}

              {/* Trigger Buttons */}
              <div className="flex items-center gap-3 pt-2">
                {!isCalibrating ? (
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.03 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={startCalibration}
                    className="cinematic-button-primary py-2.5 px-6 text-xs flex items-center gap-2 cursor-pointer"
                  >
                    <Play className="w-4 h-4 text-[#0D0F12]" />
                    <span>Start Guided Calibration</span>
                  </motion.button>
                ) : (
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.03 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={cancelCalibration}
                    className="cinematic-button-danger py-2.5 px-6 text-xs flex items-center gap-2 cursor-pointer"
                  >
                    <AlertTriangle className="w-4 h-4" />
                    <span>Cancel Sampling</span>
                  </motion.button>
                )}
              </div>
            </div>
          </BrutalCard>
        </div>

        {/* Right Column: Active Profile */}
        <div className="lg:col-span-1 space-y-4">
          <BrutalCard title="Active Baseline Profile">
            {activeCalibration ? (
              <div className="space-y-3 font-mono-telemetry text-xs">
                <div className="p-4 rounded-xl bg-[#10B981]/10 border border-[#10B981]/30 shadow-[0_0_20px_rgba(16,185,129,0.15)]">
                  <div className="text-[10px] text-[#34D399] font-heading font-bold uppercase tracking-wider">
                    Active Reference Baseline
                  </div>
                  <div className="text-3xl font-black font-heading text-white my-1">
                    {activeCalibration.baseline_rms_g.toFixed(5)} <span className="text-xs text-[#A8BCD2]">g RMS</span>
                  </div>
                  <div className="text-[11px] text-[#8E9CAE]">
                    Calculated via median of {activeCalibration.valid_windows} valid windows.
                  </div>
                </div>

                <div className="space-y-2 text-xs pt-1">
                  <div className="flex justify-between border-b border-[#A8BCD2]/10 pb-1.5">
                    <span className="text-[#8E9CAE]">Device ID:</span>
                    <span className="font-bold text-white">{activeCalibration.device_id}</span>
                  </div>
                  <div className="flex justify-between border-b border-[#A8BCD2]/10 pb-1.5">
                    <span className="text-[#8E9CAE]">Calibrated At:</span>
                    <span suppressHydrationWarning className="text-white">
                      {new Date(activeCalibration.ts).toLocaleString()}
                    </span>
                  </div>
                  <div className="flex justify-between border-b border-[#A8BCD2]/10 pb-1.5">
                    <span className="text-[#8E9CAE]">Windows:</span>
                    <span className="text-white">{activeCalibration.valid_windows} / {activeCalibration.window_count}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#8E9CAE]">Status:</span>
                    <span className="font-bold text-[#34D399]">ACTIVE (Authoritative)</span>
                  </div>
                </div>
              </div>
            ) : mode === 'demo' ? (
              <div className="space-y-3 font-mono-telemetry text-xs">
                <div className="p-4 rounded-xl bg-[#8B5CF6]/10 border border-[#8B5CF6]/30 shadow-[0_0_20px_rgba(139,92,246,0.15)]">
                  <div className="text-[10px] text-[#C4B5FD] font-heading font-bold uppercase tracking-wider">
                    3D Simulation Reference
                  </div>
                  <div className="text-3xl font-black font-heading text-white my-1">
                    0.01500 <span className="text-xs text-[#A8BCD2]">g RMS</span>
                  </div>
                  <div className="text-[11px] text-[#8E9CAE]">
                    Standard benchmark signal for interface demonstration.
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-6 text-center text-[#8E9CAE] font-mono-telemetry text-xs rounded-xl border border-dashed border-[#A8BCD2]/20 space-y-2">
                <div className="font-heading font-bold text-[#F87171]">NO ACTIVE CALIBRATION</div>
                <p className="text-[#5A6676]">
                  Node {selectedDeviceId || 'unit'} has no calibrated baseline in the database.
                  Health scores will report as <code className="bg-[#13161B] px-1 text-[#A8BCD2]">NOT_CALIBRATED</code> until baseline is established.
                </p>
              </div>
            )}
          </BrutalCard>

          <BrutalCard title="Median Baseline Algorithm">
            <div className="text-xs font-mono-telemetry space-y-2 leading-relaxed text-[#8E9CAE]">
              <p>
                <strong>Statistical Outlier Resistance:</strong> Mean RMS is vulnerable to sudden mechanical taps. The median provides robust resistance against sporadic transient shocks during stationary calibration.
              </p>
              <div className="p-2.5 rounded-lg bg-[#13161B] border border-[#A8BCD2]/15 text-[#A8BCD2] text-[11px]">
                <code>baselineRmsG = median(combinedRmsG[1..N])</code>
              </div>
            </div>
          </BrutalCard>
        </div>
      </motion.div>
    </motion.div>
  );
}
