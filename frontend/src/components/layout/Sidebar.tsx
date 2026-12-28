'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Activity,
  Cpu,
  Target,
  AlertTriangle,
  Sliders,
  Sparkles,
} from 'lucide-react';
import { useMode } from '@/context/ModeContext';
import { motion } from 'motion/react';

export default function Sidebar() {
  const pathname = usePathname();
  const { mode } = useMode();

  const navItems = [
    { label: 'Track Dashboard', href: '/', icon: LayoutDashboard },
    { label: 'Live Vibration Monitor', href: '/live', icon: Activity },
    { label: 'Track Sensor Nodes', href: '/devices', icon: Cpu },
    { label: 'Sensor Calibration', href: '/calibration', icon: Target },
    { label: 'Safety Alerts & History', href: '/alerts', icon: AlertTriangle },
    { label: 'System Settings', href: '/settings', icon: Sliders },
  ];

  return (
    <aside className="w-full md:w-64 bg-[#13161B]/70 backdrop-blur-xl border-b md:border-b-0 md:border-r border-[#A8BCD2]/15 flex flex-col justify-between shrink-0 p-3">
      <div>
        {/* Navigation list */}
        <nav className="space-y-1.5">
          {navItems.map((item) => {
            const isActive =
              item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
            const Icon = item.icon;

            return (
              <motion.div
                key={item.href}
                whileHover={{ x: 3 }}
                whileTap={{ scale: 0.98 }}
                transition={{ duration: 0.15 }}
              >
                <Link
                  href={item.href}
                  className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-xs font-heading font-medium tracking-wide transition-all border ${
                    isActive
                      ? 'bg-gradient-to-r from-[#1B1E23] to-[#20252C] text-[#F1F5F9] border-[#A8BCD2]/30 shadow-[0_4px_20px_rgba(0,0,0,0.5),_0_0_15px_rgba(168,188,210,0.12)]'
                      : 'text-[#8E9CAE] border-transparent hover:border-[#A8BCD2]/20 hover:bg-[#1B1E23]/60 hover:text-[#F1F5F9]'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 transition-transform ${
                      isActive ? 'text-[#A8BCD2] scale-110' : 'text-[#8E9CAE]'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </Link>
              </motion.div>
            );
          })}
        </nav>
      </div>

      {/* Mode Status Footer Card */}
      <div className="p-3.5 rounded-xl border border-[#A8BCD2]/15 bg-gradient-to-b from-[#1B1E23]/90 to-[#13161B] shadow-[0_8px_20px_rgba(0,0,0,0.5)] hidden md:block">
        <div className="flex items-center gap-1.5 text-[10px] uppercase font-bold text-[#8E9CAE] tracking-wider mb-1.5">
          <Sparkles className="w-3 h-3 text-[#A8BCD2]" />
          <span>Data Source</span>
        </div>
        <div
          className={`px-2.5 py-1 rounded-md text-xs font-heading font-semibold uppercase tracking-wide border transition-all ${
            mode === 'real'
              ? 'bg-[#10B981]/15 text-[#34D399] border-[#10B981]/30 shadow-[0_0_12px_rgba(16,185,129,0.2)]'
              : 'bg-[#8B5CF6]/15 text-[#C4B5FD] border-[#8B5CF6]/30 shadow-[0_0_12px_rgba(139,92,246,0.2)]'
          }`}
        >
          {mode === 'real' ? '● Real Hardware' : '◆ Demo Simulation'}
        </div>
        <div className="mt-2 text-[10px] text-[#8E9CAE] leading-relaxed font-mono-telemetry">
          MPU6050 ➔ ESP8266 ➔ Wi-Fi ➔ Server
        </div>
      </div>
    </aside>
  );
}
