'use client';

import React from 'react';
import { useMode } from '@/context/ModeContext';
import { motion } from 'motion/react';
import { Cpu, Sparkles, CheckCircle2 } from 'lucide-react';

interface ModeToggleProps {
  size?: 'sm' | 'md' | 'lg';
  showDetails?: boolean;
  className?: string;
}

export default function ModeToggle({
  size = 'md',
  showDetails = false,
  className = '',
}: ModeToggleProps) {
  const { mode, setMode } = useMode();

  return (
    <div
      role="radiogroup"
      aria-label="Telemetry Data Mode Selection"
      className={`inline-flex flex-col gap-1.5 ${className}`}
    >
      {/* Sliding Toggle Control */}
      <div className="relative p-1 bg-[#13161B] border border-[#A8BCD2]/20 rounded-full flex items-center shadow-[inset_0_2px_4px_rgba(0,0,0,0.6)] backdrop-blur-md">
        {/* Real Hardware Button */}
        <motion.button
          type="button"
          role="radio"
          aria-checked={mode === 'real'}
          onClick={() => setMode('real')}
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          transition={{ duration: 0.15 }}
          className={`relative z-10 flex items-center gap-2 rounded-full font-heading font-bold transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#10B981] ${
            size === 'sm'
              ? 'px-3 py-1 text-xs'
              : size === 'lg'
              ? 'px-5 py-2.5 text-sm md:text-base'
              : 'px-4 py-1.5 text-xs md:text-sm'
          } ${
            mode === 'real'
              ? 'text-white'
              : 'text-[#8E9CAE] hover:text-[#F1F5F9]'
          }`}
        >
          {/* Active Sliding Background for Real */}
          {mode === 'real' && (
            <motion.div
              layoutId="mode-pill-active"
              className="absolute inset-0 rounded-full bg-gradient-to-r from-[#10B981] to-[#059669] shadow-[0_0_20px_rgba(16,185,129,0.45)] border border-[#34D399]/40"
              transition={{ type: 'spring', stiffness: 450, damping: 30 }}
            />
          )}

          <span className="relative z-10 flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full transition-all ${
                mode === 'real'
                  ? 'bg-white shadow-[0_0_8px_#FFFFFF] animate-pulse'
                  : 'bg-[#10B981]/50'
              }`}
            />
            <Cpu className="w-3.5 h-3.5" />
            <span>Real Hardware</span>
          </span>
        </motion.button>

        {/* Demo Simulation Button */}
        <motion.button
          type="button"
          role="radio"
          aria-checked={mode === 'demo'}
          onClick={() => setMode('demo')}
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          transition={{ duration: 0.15 }}
          className={`relative z-10 flex items-center gap-2 rounded-full font-heading font-bold transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6] ${
            size === 'sm'
              ? 'px-3 py-1 text-xs'
              : size === 'lg'
              ? 'px-5 py-2.5 text-sm md:text-base'
              : 'px-4 py-1.5 text-xs md:text-sm'
          } ${
            mode === 'demo'
              ? 'text-white'
              : 'text-[#8E9CAE] hover:text-[#F1F5F9]'
          }`}
        >
          {/* Active Sliding Background for Demo */}
          {mode === 'demo' && (
            <motion.div
              layoutId="mode-pill-active"
              className="absolute inset-0 rounded-full bg-gradient-to-r from-[#8B5CF6] to-[#6D28D9] shadow-[0_0_20px_rgba(139,92,246,0.45)] border border-[#A78BFA]/40"
              transition={{ type: 'spring', stiffness: 450, damping: 30 }}
            />
          )}

          <span className="relative z-10 flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full transition-all ${
                mode === 'demo'
                  ? 'bg-white shadow-[0_0_8px_#FFFFFF]'
                  : 'bg-[#8B5CF6]/50'
              }`}
            />
            <Sparkles className="w-3.5 h-3.5" />
            <span>Demo Simulation</span>
          </span>
        </motion.button>
      </div>

      {/* Optional explanatory caption below toggle */}
      {showDetails && (
        <div className="flex items-center gap-1.5 text-[11px] font-mono-telemetry text-[#8E9CAE] px-1">
          <CheckCircle2 className="w-3 h-3 text-[#A8BCD2]" />
          <span>
            {mode === 'real'
              ? 'Listening for Wi-Fi telemetry from physical ESP8266 + MPU6050'
              : 'Streaming 100 Hz synthetic vibration baseline with periodic anomalies'}
          </span>
        </div>
      )}
    </div>
  );
}
