'use client';

import React from 'react';
import { motion } from 'motion/react';

interface BrutalCardProps {
  title?: string;
  subtitle?: string;
  badge?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  headerAction?: React.ReactNode;
  dark?: boolean;
  enableHover?: boolean;
}

export default function BrutalCard({
  title,
  subtitle,
  badge,
  children,
  className = '',
  headerAction,
  enableHover = true,
}: BrutalCardProps) {
  return (
    <motion.div
      whileHover={enableHover ? { y: -2, borderColor: 'rgba(168, 188, 210, 0.3)' } : undefined}
      transition={{ duration: 0.2 }}
      className={`rounded-xl border border-[#A8BCD2]/15 bg-gradient-to-b from-[#1B1E23]/95 to-[#13161B]/95 shadow-[0_12px_36px_rgba(0,0,0,0.5),_inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md overflow-hidden transition-all ${className}`}
    >
      {(title || badge || headerAction) && (
        <div className="flex items-center justify-between px-4 md:px-5 py-3 border-b border-[#A8BCD2]/10 bg-[#16191E]/60">
          <div className="flex items-center gap-2.5 min-w-0">
            {title && (
              <h3 className="font-heading font-bold text-xs md:text-sm tracking-tight text-[#F1F5F9] truncate">
                {title}
              </h3>
            )}
            {subtitle && (
              <span className="text-xs text-[#8E9CAE] hidden sm:inline font-mono-telemetry">
                {subtitle}
              </span>
            )}
            {badge}
          </div>
          {headerAction && <div className="flex items-center gap-2">{headerAction}</div>}
        </div>
      )}
      <div className="p-4 md:p-5">{children}</div>
    </motion.div>
  );
}
