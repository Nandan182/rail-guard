'use client';

import React from 'react';
import { motion } from 'motion/react';

interface MetricBoxProps {
  label: string;
  value: React.ReactNode;
  unit?: string;
  subtext?: React.ReactNode;
  statusBadge?: React.ReactNode;
  highlight?: 'normal' | 'warning' | 'critical' | 'blue' | 'none';
  className?: string;
  progress?: {
    value: number; // 0 to 100
  };
}

export default function MetricBox({
  label,
  value,
  unit,
  subtext,
  statusBadge,
  highlight = 'none',
  className = '',
  progress,
}: MetricBoxProps) {
  let borderColor = 'border-[#A8BCD2]/15';
  let glowColor = '';
  let valueColor = 'text-[#F1F5F9]';

  if (highlight === 'warning') {
    borderColor = 'border-[#F59E0B]/40';
    glowColor = 'shadow-[0_0_20px_rgba(245,158,11,0.15)]';
    valueColor = 'text-[#FBBF24]';
  } else if (highlight === 'critical') {
    borderColor = 'border-[#EF4444]/40';
    glowColor = 'shadow-[0_0_25px_rgba(239,68,68,0.2)]';
    valueColor = 'text-[#F87171]';
  } else if (highlight === 'normal') {
    borderColor = 'border-[#10B981]/30';
    glowColor = 'shadow-[0_0_20px_rgba(16,185,129,0.15)]';
    valueColor = 'text-[#34D399]';
  } else if (highlight === 'blue') {
    borderColor = 'border-[#2457FF]/40';
    glowColor = 'shadow-[0_0_25px_rgba(36,87,255,0.25)]';
    valueColor = 'text-[#93C5FD]';
  }

  return (
    <motion.div
      whileHover={{ y: -3, scale: 1.01 }}
      transition={{ duration: 0.2 }}
      className={`rounded-xl border ${borderColor} bg-gradient-to-b from-[#1B1E23] to-[#13161B] shadow-[0_8px_30px_rgba(0,0,0,0.6),_inset_0_1px_0_rgba(255,255,255,0.06)] flex flex-col justify-between overflow-hidden transition-all duration-300 hover:border-[#A8BCD2]/35 ${glowColor} ${className}`}
    >
      {/* Label bar */}
      <div className="px-4 py-2.5 border-b border-[#A8BCD2]/10 bg-[#16191E]/60 flex items-center justify-between">
        <span className="text-[11px] font-heading font-semibold uppercase tracking-wider text-[#8E9CAE]">
          {label}
        </span>
        {statusBadge}
      </div>

      {/* Main value readout */}
      <div className="p-4 md:p-5 flex-1 flex flex-col justify-center">
        <div className="flex items-baseline gap-2">
          <span className={`text-3xl md:text-4xl font-black font-heading tracking-tight ${valueColor}`}>
            {value}
          </span>
          {unit && (
            <span className="text-xs font-semibold text-[#A8BCD2] font-mono-telemetry uppercase tracking-wider">
              {unit}
            </span>
          )}
        </div>
        {subtext && (
          <div className="mt-2 text-xs text-[#8E9CAE] font-mono-telemetry leading-snug">
            {subtext}
          </div>
        )}
        {progress && (
          <div className="mt-3 w-full bg-[#101318] h-2 rounded-full overflow-hidden p-0.5 border border-[#A8BCD2]/20 shadow-inner">
            <div
              className={`h-full rounded-full transition-all duration-300 ease-out ${
                progress.value >= 70
                  ? 'bg-gradient-to-r from-[#10B981] to-[#34D399] shadow-[0_0_10px_#10B981]'
                  : progress.value >= 45
                  ? 'bg-gradient-to-r from-[#F59E0B] to-[#FBBF24] shadow-[0_0_10px_#F59E0B]'
                  : 'bg-gradient-to-r from-[#EF4444] to-[#F87171] shadow-[0_0_10px_#EF4444]'
              }`}
              style={{ width: `${Math.max(3, Math.min(100, progress.value))}%` }}
            />
          </div>
        )}
      </div>
    </motion.div>
  );
}
