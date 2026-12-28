'use client';

import React, { useState } from 'react';
import { useMode } from '@/context/ModeContext';
import { api } from '@/lib/api';
import { Device } from '@/types';
import BrutalCard from '@/components/ui/BrutalCard';
import StatusPill from '@/components/ui/StatusPill';
import { motion } from 'motion/react';
import {
  Cpu,
  Plus,
  RotateCw,
  CheckCircle,
  XCircle,
  Copy,
  Check,
  Trash2,
  Terminal,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';

export default function DeviceManagementPage() {
  const { devices, refreshDevices, adminKey, setIsKeyModalOpen, setSelectedDeviceId } = useMode();

  // New device registration form state
  const [newDeviceId, setNewDeviceId] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newSensorType, setNewSensorType] = useState<'MPU6050' | 'MPU6500'>('MPU6050');
  const [regError, setRegError] = useState<string | null>(null);
  const [isRegistering, setIsRegistering] = useState(false);

  // Issued token modal state
  const [issuedToken, setIssuedToken] = useState<{
    deviceId: string;
    token: string;
    note: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  // Selected device for setup instructions preview
  const [setupPreviewDevice, setSetupPreviewDevice] = useState<Device | null>(null);

  // Action states
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminKey) {
      setIsKeyModalOpen(true);
      return;
    }

    const trimmedId = newDeviceId.trim();
    if (!trimmedId) {
      setRegError('Device ID is required.');
      return;
    }

    setIsRegistering(true);
    setRegError(null);

    try {
      const res = await api.devices.create(
        trimmedId,
        newSensorType,
        newDisplayName.trim() || undefined
      );
      setIssuedToken({
        deviceId: res.deviceId,
        token: res.token,
        note: res.note,
      });
      setNewDeviceId('');
      setNewDisplayName('');
      await refreshDevices();
    } catch (err: any) {
      setRegError(err.message || 'Failed to register device');
    } finally {
      setIsRegistering(false);
    }
  };

  const handleApprove = async (deviceId: string) => {
    if (!adminKey) return setIsKeyModalOpen(true);
    setActionLoading(`approve-${deviceId}`);
    setActionError(null);
    try {
      await api.devices.approve(deviceId);
      await refreshDevices();
    } catch (err: any) {
      setActionError(`Failed to approve ${deviceId}: ${err.message}`);
    } finally {
      setActionLoading(null);
    }
  };

  const handleDeny = async (deviceId: string) => {
    if (!adminKey) return setIsKeyModalOpen(true);
    setActionLoading(`deny-${deviceId}`);
    setActionError(null);
    try {
      await api.devices.deny(deviceId);
      await refreshDevices();
    } catch (err: any) {
      setActionError(`Failed to deny ${deviceId}: ${err.message}`);
    } finally {
      setActionLoading(null);
    }
  };

  const handleRotate = async (deviceId: string) => {
    if (!adminKey) return setIsKeyModalOpen(true);
    if (!confirm(`Rotate token for ${deviceId}? The ESP8266 will stop transmitting until re-flashed with the new token.`)) {
      return;
    }
    setActionLoading(`rotate-${deviceId}`);
    setActionError(null);
    try {
      const res = await api.devices.rotate(deviceId);
      setIssuedToken({
        deviceId: res.deviceId,
        token: res.token,
        note: res.note || 'Token rotated. Replace DEVICE_TOKEN in your ESP8266 code.',
      });
      await refreshDevices();
    } catch (err: any) {
      setActionError(`Failed to rotate token: ${err.message}`);
    } finally {
      setActionLoading(null);
    }
  };

  const handleDeactivate = async (deviceId: string) => {
    if (!adminKey) return setIsKeyModalOpen(true);
    if (!confirm(`Deactivate node ${deviceId}? Ingestion will be rejected.`)) return;
    setActionLoading(`deact-${deviceId}`);
    try {
      await api.devices.delete(deviceId);
      await refreshDevices();
    } catch (err: any) {
      setActionError(`Deactivation failed: ${err.message}`);
    } finally {
      setActionLoading(null);
    }
  };

  const copyToken = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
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
        className="flex flex-wrap items-center justify-between gap-4 border-b border-[#A8BCD2]/15 pb-4"
      >
        <div>
          <h1 className="text-xl md:text-2xl font-heading font-extrabold tracking-tight text-white flex items-center gap-2">
            <span>Track Sensor Nodes & Devices</span>
            <Sparkles className="w-5 h-5 text-[#A8BCD2]" />
          </h1>
          <p className="text-xs text-[#8E9CAE] font-mono-telemetry mt-1">
            Connect and manage ESP8266 track vibration sensors, check connection status, and view security tokens.
          </p>
        </div>

        {!adminKey && (
          <motion.button
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.97 }}
            onClick={() => setIsKeyModalOpen(true)}
            className="cinematic-button-danger text-xs flex items-center gap-2 cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Admin Auth Required for Management</span>
          </motion.button>
        )}
      </motion.div>

      {actionError && (
        <div className="p-3.5 bg-[#EF4444]/15 border border-[#EF4444]/40 text-[#F87171] rounded-xl text-xs font-mono-telemetry font-bold">
          {actionError}
        </div>
      )}

      {/* Token Modal */}
      {issuedToken && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-in fade-in duration-200">
          <motion.div
            initial={{ scale: 0.92, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="w-full max-w-xl bg-[#13161B] border border-[#A8BCD2]/30 rounded-2xl shadow-[0_25px_60px_rgba(0,0,0,0.9)] overflow-hidden"
          >
            <div className="bg-[#1B1E23] text-white p-4 flex items-center justify-between border-b border-[#A8BCD2]/15">
              <span className="font-heading font-bold text-xs flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#A8BCD2]" />
                Security Ingestion Token Issued — Copy Now
              </span>
              <button
                onClick={() => setIssuedToken(null)}
                className="text-[#8E9CAE] hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-6 space-y-4 font-mono-telemetry text-xs">
              <div className="p-3.5 bg-[#F59E0B]/10 rounded-xl border border-[#F59E0B]/30 text-[#FBBF24]">
                <strong>SECURITY PROTOCOL:</strong> This bearer token is displayed <strong>EXACTLY ONCE</strong>.
                The RailGuard database stores only its SHA-256 cryptographic hash. Neither administrators nor database operators can recover this token later.
              </div>

              <div>
                <label className="block text-xs font-heading font-semibold text-[#8E9CAE] mb-1">
                  Device ID:
                </label>
                <div className="font-mono-telemetry font-bold text-sm text-white bg-[#1B1E23] p-2.5 rounded-lg border border-[#A8BCD2]/20">
                  {issuedToken.deviceId}
                </div>
              </div>

              <div>
                <label className="block text-xs font-heading font-semibold text-[#8E9CAE] mb-1">
                  Ingestion Bearer Token:
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={issuedToken.token}
                    className="flex-1 bg-[#1B1E23] border border-[#A8BCD2]/30 rounded-lg p-2.5 font-mono-telemetry text-xs font-bold text-[#A8BCD2] select-all focus:outline-none"
                  />
                  <motion.button
                    whileTap={{ scale: 0.95 }}
                    onClick={() => copyToken(issuedToken.token)}
                    className="cinematic-button-primary text-xs flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    {copied ? <Check className="w-4 h-4 text-[#0D0F12]" /> : <Copy className="w-4 h-4" />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </motion.button>
                </div>
              </div>

              <div className="pt-3 border-t border-[#A8BCD2]/15 flex justify-end">
                <button
                  onClick={() => setIssuedToken(null)}
                  className="cinematic-button text-xs cursor-pointer"
                >
                  I Have Secured This Token
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}

      {/* Main Grid: Registration Form & Devices Table */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, delay: 0.05 }}
        className="grid grid-cols-1 lg:grid-cols-3 gap-6"
      >
        {/* Register New Unit Form */}
        <div className="lg:col-span-1">
          <BrutalCard title="Provision New NodeMCU Unit">
            <form onSubmit={handleRegister} className="space-y-4">
              <div>
                <label className="block text-xs font-heading font-semibold text-[#8E9CAE] mb-1">
                  Device Identifier *
                </label>
                <input
                  type="text"
                  placeholder="e.g. RG-ESP-001"
                  value={newDeviceId}
                  onChange={(e) => setNewDeviceId(e.target.value)}
                  className="w-full bg-[#13161B] border border-[#A8BCD2]/25 rounded-xl p-2.5 font-mono-telemetry text-xs text-white focus:outline-none focus:border-[#A8BCD2]"
                  required
                />
                <span className="text-[10px] text-[#5A6676] font-mono-telemetry mt-1 block">
                  3–63 chars (letters, digits, - or _)
                </span>
              </div>

              <div>
                <label className="block text-xs font-heading font-semibold text-[#8E9CAE] mb-1">
                  Descriptive Label (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Track Section North KM-14"
                  value={newDisplayName}
                  onChange={(e) => setNewDisplayName(e.target.value)}
                  className="w-full bg-[#13161B] border border-[#A8BCD2]/25 rounded-xl p-2.5 font-mono-telemetry text-xs text-white focus:outline-none focus:border-[#A8BCD2]"
                />
              </div>

              <div>
                <label className="block text-xs font-heading font-semibold text-[#8E9CAE] mb-1">
                  Sensor Chipset *
                </label>
                <select
                  value={newSensorType}
                  onChange={(e) => setNewSensorType(e.target.value as any)}
                  className="w-full bg-[#13161B] border border-[#A8BCD2]/25 rounded-xl p-2.5 font-mono-telemetry text-xs text-white focus:outline-none focus:border-[#A8BCD2] cursor-pointer"
                >
                  <option value="MPU6050">MPU6050 (±2g, 16384 LSB/g, WhoAmI 0x68)</option>
                  <option value="MPU6500">MPU6500 (±2g, 16384 LSB/g, WhoAmI 0x70)</option>
                </select>
              </div>

              {regError && (
                <div className="p-3 bg-[#EF4444]/15 border border-[#EF4444]/40 text-[#F87171] rounded-xl text-xs font-mono-telemetry font-bold">
                  {regError}
                </div>
              )}

              <motion.button
                type="submit"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                disabled={isRegistering}
                className="w-full cinematic-button-primary py-2.5 text-xs flex items-center justify-center gap-2 mt-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{isRegistering ? 'Generating Token...' : 'Register Device & Generate Token'}</span>
              </motion.button>
            </form>
          </BrutalCard>
        </div>

        {/* Registered Devices List */}
        <div className="lg:col-span-2">
          <BrutalCard
            title={`Active Fleet Inventory (${devices.length} Units)`}
            headerAction={
              <button
                onClick={() => refreshDevices()}
                className="cinematic-button py-1 px-2.5 text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCw className="w-3 h-3" />
                <span>Sync</span>
              </button>
            }
          >
            {devices.length === 0 ? (
              <div className="p-8 text-center text-[#8E9CAE] font-mono-telemetry text-xs rounded-xl border border-dashed border-[#A8BCD2]/20">
                No physical devices registered in the RailGuard database. Use the provisioning form on the left to add your first NodeMCU sensor.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left font-mono-telemetry text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#A8BCD2]/15 text-[#8E9CAE]">
                      <th className="p-3 font-heading uppercase font-semibold">Device ID</th>
                      <th className="p-3 font-heading uppercase font-semibold">Sensor</th>
                      <th className="p-3 font-heading uppercase font-semibold">Status</th>
                      <th className="p-3 font-heading uppercase font-semibold">Last Activity</th>
                      <th className="p-3 font-heading uppercase font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#A8BCD2]/10">
                    {devices.map((d) => (
                      <tr
                        key={d.deviceId}
                        className={`hover:bg-[#1B1E23]/60 transition-colors ${
                          d.deactivated ? 'opacity-50' : ''
                        }`}
                      >
                        <td className="p-3">
                          <div className="font-bold text-white">{d.deviceId}</div>
                          {d.displayName && (
                            <div className="text-[10px] text-[#8E9CAE]">{d.displayName}</div>
                          )}
                        </td>
                        <td className="p-3">
                          <span className="bg-[#13161B] px-2 py-0.5 rounded border border-[#A8BCD2]/20 text-[10px] font-bold text-[#A8BCD2]">
                            {d.sensorType}
                          </span>
                        </td>
                        <td className="p-3">
                          <div className="space-y-1">
                            <StatusPill type="device" value={d.status} />
                            <div>
                              <span
                                className={`text-[10px] font-bold ${
                                  d.online ? 'text-[#34D399]' : 'text-[#8E9CAE]'
                                }`}
                              >
                                {d.online ? '● ONLINE' : '○ OFFLINE'}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="p-3 text-[11px] text-[#8E9CAE]">
                          {d.lastSeen ? (
                            <div>
                              <div suppressHydrationWarning>{new Date(d.lastSeen).toLocaleTimeString()}</div>
                              <div className="text-[9px] text-[#5A6676]">
                                {Math.round((Date.now() - d.lastSeen) / 1000)}s ago
                              </div>
                            </div>
                          ) : (
                            <span className="italic text-[#5A6676]">Never seen</span>
                          )}
                        </td>
                        <td className="p-3 text-right space-x-1.5">
                          <button
                            onClick={() => {
                              setSelectedDeviceId(d.deviceId);
                              setSetupPreviewDevice(d);
                            }}
                            title="View Setup Config"
                            className="p-1.5 rounded-lg border border-[#A8BCD2]/20 bg-[#13161B] hover:bg-[#20252D] cursor-pointer inline-block text-[#A8BCD2]"
                          >
                            <Terminal className="w-3.5 h-3.5" />
                          </button>

                          {d.status === 'pending' && (
                            <>
                              <button
                                onClick={() => handleApprove(d.deviceId)}
                                disabled={actionLoading === `approve-${d.deviceId}`}
                                title="Approve Device Ingestion"
                                className="p-1.5 rounded-lg border border-[#10B981]/40 bg-[#10B981]/15 text-[#34D399] hover:bg-[#10B981]/30 cursor-pointer inline-block"
                              >
                                <CheckCircle className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleDeny(d.deviceId)}
                                disabled={actionLoading === `deny-${d.deviceId}`}
                                title="Deny Device"
                                className="p-1.5 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/15 text-[#F87171] hover:bg-[#EF4444]/30 cursor-pointer inline-block"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}

                          <button
                            onClick={() => handleRotate(d.deviceId)}
                            disabled={actionLoading === `rotate-${d.deviceId}`}
                            title="Rotate Device Token"
                            className="p-1.5 rounded-lg border border-[#A8BCD2]/20 bg-[#13161B] hover:bg-[#20252D] cursor-pointer inline-block text-[#F1F5F9]"
                          >
                            <RotateCw
                              className={`w-3.5 h-3.5 ${
                                actionLoading === `rotate-${d.deviceId}` ? 'animate-spin' : ''
                              }`}
                            />
                          </button>

                          {!d.deactivated && (
                            <button
                              onClick={() => handleDeactivate(d.deviceId)}
                              disabled={actionLoading === `deact-${d.deviceId}`}
                              title="Deactivate Device"
                              className="p-1.5 rounded-lg border border-[#EF4444]/30 bg-[#EF4444]/10 text-[#F87171] hover:bg-[#EF4444] hover:text-white cursor-pointer inline-block"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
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
        </div>
      </motion.div>

      {/* Firmware Configuration & Wiring Instructions */}
      <motion.div
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.1 }}
        className="grid grid-cols-1 lg:grid-cols-2 gap-6"
      >
        <BrutalCard
          title="ESP8266 Firmware Configuration Parameter Block"
          subtitle="Paste directly into firmware/railguard_esp8266.ino"
        >
          <div className="space-y-3 font-mono-telemetry text-xs">
            <p className="text-[#8E9CAE]">
              Configure the sketch with your network parameters and the generated token:
            </p>

            <pre className="p-4 rounded-xl bg-[#0D0F12] text-[#34D399] border border-[#A8BCD2]/20 overflow-x-auto text-[11px] leading-relaxed shadow-inner">
{`// ===================== RAILGUARD CONFIG =====================
const char* WIFI_SSID   = "YOUR_WIFI_NAME";       // 2.4 GHz only
const char* WIFI_PASS   = "YOUR_WIFI_PASSWORD";   // Never stored on server
const char* SERVER_HOST = "192.168.1.50";         // Backend IP or domain
const uint16_t SERVER_PORT = 3000;                // 3000 HTTP, 443 HTTPS
const bool USE_HTTPS    = false;                  // true for production SSL
const char* DEVICE_ID   = "${setupPreviewDevice?.deviceId || 'RG-ESP-001'}"; // Must match registration
const char* DEVICE_TOKEN= "PASTE_TOKEN_HERE";     // Bearer ingestion token
const char* SENSOR_TYPE = "${setupPreviewDevice?.sensorType || 'MPU6050'}";    // MPU6050 or MPU6500
const uint16_t SAMPLE_MS= 10;                     // 10ms = 100 Hz sampling
const uint16_t REPORT_MS= 1000;                   // 1000ms upload window
// ============================================================`}
            </pre>

            <div className="p-3 rounded-lg bg-[#13161B] border border-[#A8BCD2]/15 text-[#8E9CAE] text-[11px]">
              <strong className="text-white">Security Invariant:</strong> The physical ESP8266 transmits data directly over Wi-Fi
              without requiring any pairing, USB, Bluetooth, or browser connection.
            </div>
          </div>
        </BrutalCard>

        <BrutalCard title="Physical Wiring & Diagnostic Checklist">
          <div className="space-y-3 font-mono-telemetry text-xs">
            <div className="p-3.5 rounded-xl bg-[#13161B] border border-[#A8BCD2]/15">
              <div className="font-heading font-bold text-white uppercase mb-2">
                NodeMCU (ESP8266) ↔ MPU6050/6500 Pinout
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px] text-[#A8BCD2]">
                <div>• VCC → 3.3V (Check regulator)</div>
                <div>• GND → GND (Common Ground)</div>
                <div>• SCL → D1 (GPIO 5)</div>
                <div>• SDA → D2 (GPIO 4)</div>
                <div>• AD0 → GND (I2C Addr 0x68)</div>
                <div>• INT → NC (Polled I2C)</div>
              </div>
            </div>

            <div className="space-y-2 text-[11px] text-[#8E9CAE]">
              <div className="p-2.5 rounded-lg border border-[#A8BCD2]/15 bg-[#13161B]">
                <strong className="text-white">Sensor Not Responding:</strong> Check address 0x68/0x69 with I2C scanner. Verify module is powered with stable 3.3V.
              </div>
              <div className="p-2.5 rounded-lg border border-[#A8BCD2]/15 bg-[#13161B]">
                <strong className="text-white">Wi-Fi Reconnection:</strong> ESP8266 supports 2.4 GHz only. Ensure AP allows local TCP traffic to port 3000.
              </div>
              <div className="p-2.5 rounded-lg border border-[#A8BCD2]/15 bg-[#13161B]">
                <strong className="text-white">HTTP 401 Unauthorized:</strong> Device token missing or rotated. Copy new token and reflash node.
              </div>
              <div className="p-2.5 rounded-lg border border-[#A8BCD2]/15 bg-[#13161B]">
                <strong className="text-white">HTTP 403 Forbidden:</strong> Node status is PENDING or DENIED. Click "Approve" in inventory table above.
              </div>
            </div>
          </div>
        </BrutalCard>
      </motion.div>
    </motion.div>
  );
}
