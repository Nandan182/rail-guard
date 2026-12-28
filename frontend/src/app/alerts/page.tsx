'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useMode } from '@/context/ModeContext';
import { api } from '@/lib/api';
import { Alert, AuditEntry } from '@/types';
import BrutalCard from '@/components/ui/BrutalCard';
import StatusPill from '@/components/ui/StatusPill';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  RotateCw,
  CheckCircle,
  Filter,
  Sparkles,
} from 'lucide-react';

export default function AlertsHistoryPage() {
  const { mode, selectedDeviceId, devices, adminKey, setIsKeyModalOpen } = useMode();

  const [activeTab, setActiveTab] = useState<'alerts' | 'audit'>('alerts');
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [auditLog, setAuditLog] = useState<AuditEntry[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // Filters
  const [filterSeverity, setFilterSeverity] = useState<string>('all');
  const [filterType, setFilterType] = useState<string>('all');
  const [filterAck, setFilterAck] = useState<string>('all');
  const [filterDevice, setFilterDevice] = useState<string>('all');

  // Acknowledging modal
  const [acknowledgingAlert, setAcknowledgingAlert] = useState<Alert | null>(null);
  const [ackNote, setAckNote] = useState('');
  const [isSubmittingAck, setIsSubmittingAck] = useState(false);

  const fetchAlertsAndAudit = useCallback(async () => {
    if (mode === 'real' && !adminKey) return;
    setIsLoading(true);

    try {
      if (mode === 'real') {
        const [alertRes, auditRes] = await Promise.all([
          api.alerts.list({
            deviceId: filterDevice !== 'all' ? filterDevice : undefined,
            type: filterType !== 'all' ? filterType : undefined,
            ack: filterAck === 'open' ? '0' : filterAck === 'ack' ? '1' : undefined,
            limit: 200,
          }),
          api.audit.list(100).catch(() => ({ ok: true, entries: [] })),
        ]);
        setAlerts(alertRes.alerts || []);
        setAuditLog(auditRes.entries || []);
      } else {
        const now = Date.now();
        setAlerts([
          {
            id: 101,
            device_id: 'DEMO-DEVICE-01',
            ts: now - 34000,
            type: 'vibration',
            severity: 'critical',
            message: 'Suspected vibration anomaly — inspect track section (RMS 0.034g > 0.030g, ratio 2.27x)',
            source: 'demo',
            acknowledged: 0,
          },
          {
            id: 102,
            device_id: 'DEMO-DEVICE-01',
            ts: now - 180000,
            type: 'vibration',
            severity: 'warning',
            message: 'Elevated vibration detected — inspection advised (RMS 0.024g > 0.022g, ratio 1.60x)',
            source: 'demo',
            acknowledged: 1,
            note: 'Confirmed simulated tap test',
            acknowledged_at: now - 150000,
          },
          {
            id: 103,
            device_id: 'DEMO-DEVICE-01',
            ts: now - 600000,
            type: 'calibration_changed',
            severity: 'info',
            message: 'Calibration baseline set to 0.01500g via 30 valid windows',
            source: 'demo',
            acknowledged: 1,
            acknowledged_at: now - 590000,
          },
        ]);
        setAuditLog([
          {
            id: 201,
            ts: now - 600000,
            actor: 'admin',
            action: 'calibration_saved',
            target: 'DEMO-DEVICE-01',
            detail: '{"baselineRmsG":0.015,"windowCount":30}',
          },
          {
            id: 202,
            ts: now - 720000,
            actor: 'admin',
            action: 'device_approved',
            target: 'DEMO-DEVICE-01',
          },
        ]);
      }
    } catch (err) {
      console.error('Fetch alerts error:', err);
    } finally {
      setIsLoading(false);
    }
  }, [mode, adminKey, filterDevice, filterType, filterAck]);

  useEffect(() => {
    fetchAlertsAndAudit();
  }, [fetchAlertsAndAudit]);

  const handleAcknowledge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!acknowledgingAlert) return;

    if (mode === 'real') {
      if (!adminKey) {
        setIsKeyModalOpen(true);
        return;
      }
      setIsSubmittingAck(true);
      try {
        await api.alerts.acknowledge(acknowledgingAlert.id, ackNote.trim());
        setAcknowledgingAlert(null);
        setAckNote('');
        await fetchAlertsAndAudit();
      } catch (err: any) {
        alert(`Failed to acknowledge alert: ${err.message}`);
      } finally {
        setIsSubmittingAck(false);
      }
    } else {
      setAlerts(
        alerts.map((a) =>
          a.id === acknowledgingAlert.id
            ? { ...a, acknowledged: 1, note: ackNote.trim(), acknowledged_at: Date.now() }
            : a
        )
      );
      setAcknowledgingAlert(null);
      setAckNote('');
    }
  };

  const filteredAlerts = alerts.filter((a) => {
    if (filterSeverity !== 'all' && a.severity !== filterSeverity) return false;
    return true;
  });

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3 }}
      className="space-y-6"
    >
      {/* Header */}
      <motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-wrap items-center justify-between gap-4 border-b border-[#A8BCD2]/15 pb-4"
      >
        <div>
          <h1 className="text-xl md:text-2xl font-heading font-extrabold tracking-tight text-white flex items-center gap-2">
            <span>Safety Alerts & History</span>
            <Sparkles className="w-5 h-5 text-[#A8BCD2]" />
          </h1>
          <p className="text-xs text-[#8E9CAE] font-mono-telemetry mt-1">
            Real-time track vibration warnings, derailment alerts, and system event history.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="border border-[#A8BCD2]/20 rounded-lg bg-[#1B1E23] p-0.5 font-heading text-xs">
            <button
              onClick={() => setActiveTab('alerts')}
              className={`px-3 py-1.5 rounded-md font-semibold transition-all cursor-pointer ${
                activeTab === 'alerts' ? 'bg-[#A8BCD2] text-[#0D0F12]' : 'text-[#8E9CAE] hover:text-white'
              }`}
            >
              Alerts ({filteredAlerts.length})
            </button>
            <button
              onClick={() => setActiveTab('audit')}
              className={`px-3 py-1.5 rounded-md font-semibold transition-all cursor-pointer ${
                activeTab === 'audit' ? 'bg-[#A8BCD2] text-[#0D0F12]' : 'text-[#8E9CAE] hover:text-white'
              }`}
            >
              Audit Log ({auditLog.length})
            </button>
          </div>

          <motion.button
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.97 }}
            onClick={() => fetchAlertsAndAudit()}
            className="cinematic-button py-1.5 px-3 text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </motion.button>
        </div>
      </motion.div>

      {/* Acknowledge Alert Modal */}
      {acknowledgingAlert && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-in fade-in duration-200">
          <motion.div
            initial={{ scale: 0.92, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="w-full max-w-md bg-[#13161B] border border-[#A8BCD2]/30 rounded-2xl shadow-[0_25px_60px_rgba(0,0,0,0.9)] overflow-hidden"
          >
            <div className="bg-[#1B1E23] text-white p-4 flex items-center justify-between border-b border-[#A8BCD2]/15">
              <span className="font-heading font-bold text-xs flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-[#34D399]" />
                Acknowledge Alert #{acknowledgingAlert.id}
              </span>
              <button
                onClick={() => setAcknowledgingAlert(null)}
                className="text-[#8E9CAE] hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAcknowledge} className="p-6 space-y-4 font-mono-telemetry text-xs">
              <div className="p-3.5 rounded-xl bg-[#1B1E23] border border-[#A8BCD2]/15">
                <div className="text-[10px] text-[#8E9CAE] uppercase font-bold">Alert Message</div>
                <div className="font-bold text-white text-xs mt-1">{acknowledgingAlert.message}</div>
                <div className="text-[10px] text-[#8E9CAE] mt-2">
                  Unit: {acknowledgingAlert.device_id} · Time: {new Date(acknowledgingAlert.ts).toLocaleString()}
                </div>
              </div>

              <div>
                <label className="block text-xs font-heading font-semibold text-[#8E9CAE] mb-1.5">
                  Inspection Observation Note (Optional)
                </label>
                <textarea
                  rows={3}
                  value={ackNote}
                  onChange={(e) => setAckNote(e.target.value)}
                  placeholder="Record track observations, wheel passage load checks, or tap tests..."
                  className="w-full bg-[#1B1E23] border border-[#A8BCD2]/25 rounded-xl p-3 text-xs text-white focus:outline-none focus:border-[#A8BCD2]"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setAcknowledgingAlert(null)}
                  className="cinematic-button text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingAck}
                  className="cinematic-button-primary text-xs cursor-pointer"
                >
                  {isSubmittingAck ? 'Saving...' : 'Confirm Acknowledgment'}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {activeTab === 'alerts' ? (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="space-y-4"
        >
          {/* Filter Bar */}
          <div className="p-3.5 rounded-xl bg-[#1B1E23]/90 border border-[#A8BCD2]/15 flex flex-wrap items-center gap-3 font-mono-telemetry text-xs backdrop-blur-md">
            <div className="flex items-center gap-1.5 font-bold uppercase text-[#A8BCD2]">
              <Filter className="w-3.5 h-3.5" />
              <span>Filters:</span>
            </div>

            <div>
              <select
                value={filterSeverity}
                onChange={(e) => setFilterSeverity(e.target.value)}
                className="bg-[#13161B] text-white border border-[#A8BCD2]/20 rounded-lg px-2.5 py-1 text-xs cursor-pointer focus:outline-none"
              >
                <option value="all">All Severities</option>
                <option value="critical">Critical Only</option>
                <option value="warning">Warning Only</option>
                <option value="info">Info Only</option>
              </select>
            </div>

            <div>
              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
                className="bg-[#13161B] text-white border border-[#A8BCD2]/20 rounded-lg px-2.5 py-1 text-xs cursor-pointer focus:outline-none"
              >
                <option value="all">All Event Types</option>
                <option value="vibration">Vibration Anomaly</option>
                <option value="hardware">Hardware / Sensor</option>
                <option value="offline">Offline / Stale</option>
                <option value="calibration">Calibration</option>
              </select>
            </div>

            <div>
              <select
                value={filterAck}
                onChange={(e) => setFilterAck(e.target.value)}
                className="bg-[#13161B] text-white border border-[#A8BCD2]/20 rounded-lg px-2.5 py-1 text-xs cursor-pointer focus:outline-none"
              >
                <option value="all">All States</option>
                <option value="open">Open (Unacknowledged)</option>
                <option value="ack">Acknowledged</option>
              </select>
            </div>

            {mode === 'real' && (
              <div>
                <select
                  value={filterDevice}
                  onChange={(e) => setFilterDevice(e.target.value)}
                  className="bg-[#13161B] text-white border border-[#A8BCD2]/20 rounded-lg px-2.5 py-1 text-xs cursor-pointer focus:outline-none"
                >
                  <option value="all">All Devices</option>
                  {devices.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.deviceId}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Alerts Table */}
          <BrutalCard title={`Alert Events Log (${filteredAlerts.length} Recorded)`}>
            {filteredAlerts.length === 0 ? (
              <div className="p-8 text-center text-[#8E9CAE] font-mono-telemetry text-xs rounded-xl border border-dashed border-[#A8BCD2]/20">
                No alerts matching the selected filter criteria.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left font-mono-telemetry text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#A8BCD2]/15 text-[#8E9CAE]">
                      <th className="p-3 font-heading uppercase font-semibold">Severity</th>
                      <th className="p-3 font-heading uppercase font-semibold">Timestamp (UTC)</th>
                      <th className="p-3 font-heading uppercase font-semibold">Device Ref</th>
                      <th className="p-3 font-heading uppercase font-semibold">Category</th>
                      <th className="p-3 font-heading uppercase font-semibold">Message & Details</th>
                      <th className="p-3 font-heading uppercase font-semibold text-right">Status / Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#A8BCD2]/10">
                    {filteredAlerts.map((a) => (
                      <tr key={a.id} className="hover:bg-[#1B1E23]/60 transition-colors">
                        <td className="p-3">
                          <StatusPill type="severity" value={a.severity} />
                        </td>
                        <td suppressHydrationWarning className="p-3 text-white">
                          <div>{new Date(a.ts).toLocaleTimeString()}</div>
                          <div className="text-[10px] text-[#8E9CAE]">
                            {new Date(a.ts).toLocaleDateString()}
                          </div>
                        </td>
                        <td className="p-3 font-bold text-white">{a.device_id}</td>
                        <td className="p-3 uppercase text-[10px] text-[#A8BCD2] font-semibold">
                          {a.type}
                        </td>
                        <td className="p-3 text-[#F1F5F9] max-w-md">
                          <div className="font-medium">{a.message}</div>
                          {a.note && (
                            <div className="text-[10px] text-[#34D399] bg-[#10B981]/10 p-1.5 rounded border border-[#10B981]/25 mt-1.5">
                              <strong>Note:</strong> {a.note}
                            </div>
                          )}
                        </td>
                        <td className="p-3 text-right">
                          {a.acknowledged ? (
                            <span className="text-[10px] font-bold text-[#34D399] bg-[#10B981]/15 px-2.5 py-1 rounded-full border border-[#10B981]/30">
                              ACKNOWLEDGED
                            </span>
                          ) : (
                            <button
                              onClick={() => {
                                setAcknowledgingAlert(a);
                                setAckNote('');
                              }}
                              className="cinematic-button py-1 px-3 text-[10px] cursor-pointer"
                            >
                              Acknowledge
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </BrutalCard>
        </motion.div>
      ) : (
        /* Audit Log Table */
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
        >
          <BrutalCard title={`Administrative Action Audit Records (${auditLog.length} Entries)`}>
            {auditLog.length === 0 ? (
              <div className="p-8 text-center text-[#8E9CAE] font-mono-telemetry text-xs rounded-xl border border-dashed border-[#A8BCD2]/20">
                No audit records stored yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left font-mono-telemetry text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#A8BCD2]/15 text-[#8E9CAE]">
                      <th className="p-3 font-heading uppercase font-semibold">Audit ID</th>
                      <th className="p-3 font-heading uppercase font-semibold">Timestamp</th>
                      <th className="p-3 font-heading uppercase font-semibold">Actor</th>
                      <th className="p-3 font-heading uppercase font-semibold">Action</th>
                      <th className="p-3 font-heading uppercase font-semibold">Target</th>
                      <th className="p-3 font-heading uppercase font-semibold">Detail Payload</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#A8BCD2]/10">
                    {auditLog.map((entry) => (
                      <tr key={entry.id} className="hover:bg-[#1B1E23]/60 transition-colors">
                        <td className="p-3 text-[#8E9CAE]">#{entry.id}</td>
                        <td suppressHydrationWarning className="p-3 text-white">
                          {new Date(entry.ts).toLocaleString()}
                        </td>
                        <td className="p-3 font-bold text-[#A8BCD2] uppercase">
                          {entry.actor}
                        </td>
                        <td className="p-3 font-bold text-white uppercase">
                          {entry.action}
                        </td>
                        <td className="p-3 font-mono-telemetry font-semibold text-[#F1F5F9]">
                          {entry.target || '—'}
                        </td>
                        <td className="p-3 text-[10px] text-[#8E9CAE] max-w-xs truncate">
                          {entry.detail || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </BrutalCard>
        </motion.div>
      )}
    </motion.div>
  );
}
