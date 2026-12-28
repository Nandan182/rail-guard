'use client';

import React from 'react';
import { ConditionStatus, ConnectionStatus, DeviceStatus, AppMode } from '@/types';

interface StatusPillProps {
  type: 'condition' | 'connection' | 'device' | 'mode' | 'severity';
  value: string;
  className?: string;
  showDot?: boolean;
}

export default function StatusPill({ type, value, className = '', showDot = true }: StatusPillProps) {
  let label = value;
  let bgClass = 'bg-[#1B1E23] text-[#8E9CAE] border-[#A8BCD2]/20';
  let dotColor = '#8E9CAE';
  let glowColor = '';

  if (type === 'condition') {
    const s = value as ConditionStatus;
    switch (s) {
      case 'NORMAL':
        label = 'NORMAL';
        bgClass = 'bg-[#10B981]/15 text-[#34D399] border-[#10B981]/30';
        dotColor = '#34D399';
        glowColor = 'shadow-[0_0_10px_rgba(52,211,153,0.3)]';
        break;
      case 'WARNING':
        label = 'WARNING';
        bgClass = 'bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/35';
        dotColor = '#FBBF24';
        glowColor = 'shadow-[0_0_10px_rgba(251,191,36,0.3)]';
        break;
      case 'CRITICAL':
        label = 'CRITICAL ANOMALY';
        bgClass = 'bg-[#EF4444]/20 text-[#F87171] border-[#EF4444]/40 animate-pulse';
        dotColor = '#EF4444';
        glowColor = 'shadow-[0_0_15px_rgba(239,68,68,0.4)]';
        break;
      case 'NOT_CALIBRATED':
        label = 'NOT CALIBRATED';
        bgClass = 'bg-[#A8BCD2]/15 text-[#A8BCD2] border-[#A8BCD2]/30';
        dotColor = '#A8BCD2';
        glowColor = 'shadow-[0_0_10px_rgba(168,188,210,0.2)]';
        break;
      case 'SENSOR_ERROR':
        label = 'SENSOR ERROR';
        bgClass = 'bg-[#EF4444]/20 text-[#F87171] border-[#EF4444]/40';
        dotColor = '#EF4444';
        break;
      case 'UNKNOWN':
      default:
        label = 'UNKNOWN / NO DATA';
        bgClass = 'bg-[#1B1E23] text-[#8E9CAE] border-[#A8BCD2]/15';
        dotColor = '#8E9CAE';
        break;
    }
  } else if (type === 'connection') {
    const s = value as ConnectionStatus;
    switch (s) {
      case 'ONLINE_RECEIVING':
        label = 'ONLINE · RECEIVING DATA';
        bgClass = 'bg-[#10B981]/15 text-[#34D399] border-[#10B981]/30';
        dotColor = '#34D399';
        glowColor = 'shadow-[0_0_10px_rgba(52,211,153,0.3)]';
        break;
      case 'ONLINE_AWAITING':
        label = 'ONLINE · AWAITING FIRST READING';
        bgClass = 'bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/35';
        dotColor = '#FBBF24';
        break;
      case 'STALE':
        label = 'STALE DATA';
        bgClass = 'bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/35';
        dotColor = '#FBBF24';
        break;
      case 'OFFLINE':
        label = 'OFFLINE';
        bgClass = 'bg-[#EF4444]/20 text-[#F87171] border-[#EF4444]/35';
        dotColor = '#EF4444';
        break;
      case 'SENSOR_ERROR':
        label = 'SENSOR ERROR';
        bgClass = 'bg-[#EF4444]/20 text-[#F87171] border-[#EF4444]/35';
        dotColor = '#EF4444';
        break;
      case 'AUTH_ERROR':
        label = 'AUTH ERROR';
        bgClass = 'bg-[#EF4444]/20 text-[#F87171] border-[#EF4444]/35';
        dotColor = '#EF4444';
        break;
      case 'BACKEND_UNAVAILABLE':
        label = 'BACKEND UNAVAILABLE';
        bgClass = 'bg-[#EF4444]/20 text-[#F87171] border-[#EF4444]/35';
        dotColor = '#EF4444';
        break;
      case 'NOT_REGISTERED':
      default:
        label = 'NOT REGISTERED';
        bgClass = 'bg-[#1B1E23] text-[#8E9CAE] border-[#A8BCD2]/15';
        dotColor = '#8E9CAE';
        break;
    }
  } else if (type === 'device') {
    const s = value as DeviceStatus;
    switch (s) {
      case 'approved':
        label = 'APPROVED';
        bgClass = 'bg-[#10B981]/15 text-[#34D399] border-[#10B981]/30';
        dotColor = '#34D399';
        break;
      case 'pending':
        label = 'PENDING APPROVAL';
        bgClass = 'bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/35';
        dotColor = '#FBBF24';
        break;
      case 'denied':
        label = 'DENIED';
        bgClass = 'bg-[#EF4444]/20 text-[#F87171] border-[#EF4444]/35';
        dotColor = '#EF4444';
        break;
    }
  } else if (type === 'mode') {
    const s = value as AppMode;
    if (s === 'real') {
      label = 'REAL DEVICE MODE';
      bgClass = 'bg-[#10B981]/15 text-[#34D399] border-[#10B981]/35';
      dotColor = '#34D399';
    } else {
      label = '3D DEMO SIMULATION';
      bgClass = 'bg-[#8B5CF6]/15 text-[#C4B5FD] border-[#8B5CF6]/35';
      dotColor = '#C4B5FD';
    }
  } else if (type === 'severity') {
    switch (value) {
      case 'critical':
        label = 'CRITICAL';
        bgClass = 'bg-[#EF4444]/20 text-[#F87171] border-[#EF4444]/40';
        dotColor = '#EF4444';
        glowColor = 'shadow-[0_0_10px_rgba(239,68,68,0.3)]';
        break;
      case 'warning':
        label = 'WARNING';
        bgClass = 'bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/35';
        dotColor = '#FBBF24';
        glowColor = 'shadow-[0_0_10px_rgba(251,191,36,0.3)]';
        break;
      case 'info':
      default:
        label = 'INFO';
        bgClass = 'bg-[#2457FF]/15 text-[#93C5FD] border-[#2457FF]/30';
        dotColor = '#93C5FD';
        break;
    }
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-heading font-semibold uppercase tracking-wider border backdrop-blur-sm ${bgClass} ${glowColor} ${className}`}
    >
      {showDot && (
        <span
          className="w-1.5 h-1.5 rounded-full inline-block"
          style={{ backgroundColor: dotColor, boxShadow: `0 0 6px ${dotColor}` }}
        />
      )}
      {label}
    </span>
  );
}
