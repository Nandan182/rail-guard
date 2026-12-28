'use client';

import React from 'react';
import { useMode } from '@/context/ModeContext';
import ModeToggle from '@/components/ui/ModeToggle';
import { motion } from 'motion/react';
import { KeyRound, Cpu, RefreshCw, Zap } from 'lucide-react';

export default function Navbar() {
  const {
    mode,
    selectedDeviceId,
    setSelectedDeviceId,
    devices,
    refreshDevices,
    isLoadingDevices,
    adminKey,
    setIsKeyModalOpen,
    backendHealthy,
  } = useMode();

  return (
    <motion.header
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="bg-[#0D0F12]/90 backdrop-blur-xl border-b border-[#A8BCD2]/15 px-4 md:px-6 py-3 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-40 transition-colors shadow-[0_4px_20px_rgba(0,0,0,0.5)]"
    >
      {/* Brand & Subtitle */}
      <div className="flex items-center gap-3">
        <a href="/" className="flex items-center gap-2.5 group">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#A8BCD2] via-[#7B93AC] to-[#2457FF] p-[1px] shadow-[0_0_20px_rgba(168,188,210,0.3)]">
            <div className="w-full h-full bg-[#13161B] rounded-[7px] flex items-center justify-center">
              <Zap className="w-4 h-4 text-[#A8BCD2] group-hover:scale-110 transition-transform" />
            </div>
          </div>
          <div className="flex flex-col">
            <span className="font-heading font-extrabold text-base md:text-lg tracking-tight leading-none text-white">
              RAIL<span className="text-[#A8BCD2]">GUARD</span>
            </span>
            <span className="text-[9px] uppercase tracking-widest text-[#8E9CAE] font-mono-telemetry font-medium">
              IoT Railway Safety Monitor
            </span>
          </div>
        </a>

        {/* Backend health status badge */}
        <div className="hidden sm:flex items-center gap-2 ml-3 pl-3 border-l border-[#A8BCD2]/15 text-xs font-mono-telemetry">
          <span
            className={`w-2 h-2 rounded-full ${
              backendHealthy
                ? 'bg-[#34D399] shadow-[0_0_10px_#34D399]'
                : 'bg-[#EF4444] animate-pulse shadow-[0_0_10px_#EF4444]'
            }`}
          />
          <span className="text-[11px] text-[#8E9CAE] font-medium">
            {backendHealthy ? 'API ONLINE' : 'API DISCONNECTED'}
          </span>
        </div>
      </div>

      {/* Right controls */}
      <div className="flex flex-wrap items-center gap-2 md:gap-3 text-xs">
        {/* Dedicated Interactive Mode Switcher */}
        <ModeToggle size="sm" />

        {/* Device selector dropdown in real mode */}
        {mode === 'real' && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="flex items-center gap-1.5 bg-[#1B1E23] border border-[#10B981]/30 rounded-lg px-2.5 py-1.5 font-mono-telemetry shadow-[0_0_12px_rgba(16,185,129,0.15)]"
          >
            <Cpu className="w-3.5 h-3.5 text-[#10B981]" />
            <select
              value={selectedDeviceId || ''}
              onChange={(e) => setSelectedDeviceId(e.target.value || null)}
              className="bg-transparent text-[#F1F5F9] text-xs font-mono-telemetry focus:outline-none cursor-pointer"
            >
              {devices.length === 0 ? (
                <option value="" className="bg-[#1B1E23] text-[#8E9CAE]">
                  No registered devices
                </option>
              ) : (
                devices.map((d) => (
                  <option
                    key={d.deviceId}
                    value={d.deviceId}
                    className="bg-[#1B1E23] text-[#F1F5F9]"
                  >
                    {d.deviceId} ({d.sensorType})
                  </option>
                ))
              )}
            </select>
            <motion.button
              type="button"
              whileHover={{ rotate: 180 }}
              whileTap={{ scale: 0.9 }}
              transition={{ duration: 0.3 }}
              onClick={() => refreshDevices()}
              disabled={isLoadingDevices}
              title="Refresh devices"
              className="text-[#8E9CAE] hover:text-[#FFFFFF] cursor-pointer ml-1"
            >
              <RefreshCw className={`w-3 h-3 ${isLoadingDevices ? 'animate-spin' : ''}`} />
            </motion.button>
          </motion.div>
        )}

        {/* Admin Key Button */}
        <motion.button
          type="button"
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.97 }}
          onClick={() => setIsKeyModalOpen(true)}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-heading font-semibold transition-all cursor-pointer ${
            adminKey
              ? 'bg-[#1B1E23] border-[#34D399]/40 text-[#34D399] shadow-[0_0_15px_rgba(52,211,153,0.15)] hover:border-[#34D399]'
              : 'cinematic-button-danger text-xs'
          }`}
        >
          <KeyRound className="w-3.5 h-3.5" />
          <span>{adminKey ? 'Admin Active' : 'Set Admin Key'}</span>
        </motion.button>
      </div>
    </motion.header>
  );
}
