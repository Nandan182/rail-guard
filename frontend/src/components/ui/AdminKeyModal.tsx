'use client';

import React, { useState } from 'react';
import { useMode } from '@/context/ModeContext';
import { KeyRound, X, ShieldAlert } from 'lucide-react';
import { motion } from 'motion/react';

export default function AdminKeyModal() {
  const { isKeyModalOpen, setIsKeyModalOpen, adminKey, saveAdminKey, removeAdminKey } = useMode();
  const [keyInput, setKeyInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!isKeyModalOpen) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyInput.trim()) {
      setError('Please enter a valid administrator key.');
      return;
    }
    if (keyInput.trim().length < 16) {
      setError('Admin key must be at least 16 characters as configured on the server.');
      return;
    }
    saveAdminKey(keyInput.trim());
    setKeyInput('');
    setError(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-in fade-in duration-200">
      <motion.div
        initial={{ scale: 0.92, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.2 }}
        className="w-full max-w-lg bg-[#13161B] border border-[#A8BCD2]/25 rounded-2xl shadow-[0_25px_60px_rgba(0,0,0,0.9),_inset_0_1px_0_rgba(255,255,255,0.1)] overflow-hidden"
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-[#1B1E23] to-[#16191E] text-[#F1F5F9] p-4 flex items-center justify-between border-b border-[#A8BCD2]/15">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-[#A8BCD2]/15 border border-[#A8BCD2]/30 flex items-center justify-center">
              <KeyRound className="w-4 h-4 text-[#A8BCD2]" />
            </div>
            <span className="font-heading font-bold text-sm tracking-tight text-white">
              Administrator Authentication
            </span>
          </div>
          <button
            onClick={() => setIsKeyModalOpen(false)}
            className="text-[#8E9CAE] hover:text-white transition-colors cursor-pointer p-1 rounded-lg hover:bg-white/5"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-4">
          <div className="flex items-start gap-3 p-3.5 bg-[#1B1E23]/90 rounded-xl border border-[#A8BCD2]/15">
            <ShieldAlert className="w-5 h-5 text-[#A8BCD2] shrink-0 mt-0.5" />
            <p className="text-xs text-[#8E9CAE] leading-relaxed">
              Administrative actions (device provisioning, token rotation, calibration updates, settings)
              require the server <code className="font-mono-telemetry bg-black/40 px-1.5 py-0.5 rounded text-[#A8BCD2] border border-[#A8BCD2]/20">ADMIN_KEY</code>.
              Keys are kept only in this tab&apos;s <code className="font-mono-telemetry bg-black/40 px-1 py-0.5 rounded text-[#A8BCD2] border border-[#A8BCD2]/20">sessionStorage</code>, cleared on sign-out or tab close, and never hardcoded in frontend code.
            </p>
          </div>

          {adminKey ? (
            <div className="p-4 bg-[#10B981]/10 rounded-xl border border-[#10B981]/30">
              <div className="text-xs uppercase font-heading font-bold text-[#34D399] mb-1">
                Active Session Authenticated
              </div>
              <div className="font-mono-telemetry text-xs text-[#8E9CAE] truncate mb-3">
                Key: ••••••••••••••••••••••••{adminKey.slice(-4)}
              </div>
              <button
                type="button"
                onClick={() => removeAdminKey()}
                className="cinematic-button-danger text-xs py-1.5 px-3 cursor-pointer"
              >
                Revoke Admin Session
              </button>
            </div>
          ) : null}

          <form onSubmit={handleSave} className="space-y-4 pt-1">
            <div>
              <label className="block text-xs font-heading font-semibold text-[#8E9CAE] mb-1.5">
                Enter Administrator Key
              </label>
              <input
                type="password"
                placeholder="Paste ADMIN_KEY from .env..."
                value={keyInput}
                onChange={(e) => {
                  setKeyInput(e.target.value);
                  if (error) setError(null);
                }}
                className="w-full bg-[#1B1E23] border border-[#A8BCD2]/25 rounded-xl p-3 font-mono-telemetry text-sm text-[#F1F5F9] focus:outline-none focus:border-[#A8BCD2] transition-colors"
                autoFocus
              />
              {error && (
                <div className="text-xs text-[#EF4444] font-medium mt-1.5">{error}</div>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#A8BCD2]/10">
              <button
                type="button"
                onClick={() => setIsKeyModalOpen(false)}
                className="cinematic-button text-xs cursor-pointer"
              >
                Cancel
              </button>
              <motion.button
                type="submit"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.97 }}
                className="cinematic-button-primary text-xs cursor-pointer"
              >
                Authenticate Session
              </motion.button>
            </div>
          </form>
        </div>
      </motion.div>
    </div>
  );
}
