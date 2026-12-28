'use client';

import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import { Reading } from '@/types';

interface VibrationChartProps {
  readings: Reading[];
  height?: number;
  mode?: 'combined' | 'axes' | 'ratio' | 'score';
  baselineRmsG?: number | null;
  warnRatio?: number;
  critRatio?: number;
  emptyMessage?: string;
}

export default function VibrationChart({
  readings,
  height = 280,
  mode = 'combined',
  baselineRmsG,
  warnRatio = 1.5,
  critRatio = 2.0,
  emptyMessage = 'Awaiting real telemetry data...',
}: VibrationChartProps) {
  const chartData = useMemo(() => {
    return readings.map((r, idx) => {
      const d = new Date(r.ts);
      const timeStr = `${d.getHours().toString().padStart(2, '0')}:${d
        .getMinutes()
        .toString()
        .padStart(2, '0')}:${d.getSeconds().toString().padStart(2, '0')}`;

      return {
        id: idx,
        ts: r.ts,
        time: timeStr,
        combined: r.combined_rms_g != null ? Number(r.combined_rms_g.toFixed(4)) : null,
        rmsX: r.rms_x_g != null ? Number(r.rms_x_g.toFixed(4)) : null,
        rmsY: r.rms_y_g != null ? Number(r.rms_y_g.toFixed(4)) : null,
        rmsZ: r.rms_z_g != null ? Number(r.rms_z_g.toFixed(4)) : null,
        peakX: r.peak_x_g != null ? Number(r.peak_x_g.toFixed(4)) : null,
        peakY: r.peak_y_g != null ? Number(r.peak_y_g.toFixed(4)) : null,
        peakZ: r.peak_z_g != null ? Number(r.peak_z_g.toFixed(4)) : null,
        ratio: r.vibration_ratio != null ? Number(r.vibration_ratio.toFixed(2)) : null,
        score: r.condition_score != null ? r.condition_score : null,
        status: r.condition_status,
      };
    });
  }, [readings]);

  if (!readings || readings.length === 0) {
    return (
      <div
        style={{ height }}
        className="w-full flex flex-col items-center justify-center rounded-xl border border-dashed border-[#A8BCD2]/20 bg-[#13161B]/50 p-6 text-center backdrop-blur-sm"
      >
        <span className="font-heading text-sm font-semibold text-[#8E9CAE] uppercase tracking-wider mb-1">
          {emptyMessage}
        </span>
        <span className="text-xs text-[#5A6676] font-mono-telemetry">
          Hardware stream is authoritative. Real mode will not fabricate signal data.
        </span>
      </div>
    );
  }

  const warnThresholdG = baselineRmsG ? Number((baselineRmsG * warnRatio).toFixed(4)) : null;
  const critThresholdG = baselineRmsG ? Number((baselineRmsG * critRatio).toFixed(4)) : null;

  return (
    <div className="w-full" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={chartData} margin={{ top: 10, right: 20, left: -10, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#1E232B" />
          <XAxis
            dataKey="time"
            stroke="#5A6676"
            tick={{ fontSize: 10, fill: '#8E9CAE', fontFamily: 'monospace' }}
            tickLine={{ stroke: '#2A313C' }}
            interval="preserveStartEnd"
          />
          <YAxis
            stroke="#5A6676"
            tick={{ fontSize: 10, fill: '#8E9CAE', fontFamily: 'monospace' }}
            tickLine={{ stroke: '#2A313C' }}
            domain={mode === 'score' ? [0, 100] : ['auto', 'auto']}
          />
          <Tooltip
            content={({ active, payload, label }) => {
              if (active && payload && payload.length) {
                const pt = payload[0].payload;
                return (
                  <div className="bg-[#13161B]/95 text-[#F1F5F9] p-3.5 rounded-xl border border-[#A8BCD2]/30 text-xs font-mono-telemetry shadow-[0_15px_35px_rgba(0,0,0,0.8)] backdrop-blur-xl">
                    <div className="font-heading font-bold text-[#F1F5F9] border-b border-[#A8BCD2]/15 pb-1.5 mb-2 flex justify-between gap-4">
                      <span>TIMESTAMP: {label}</span>
                      <span className="text-[#A8BCD2] uppercase font-semibold">{pt.status || 'DATA'}</span>
                    </div>
                    {mode === 'combined' && (
                      <div className="space-y-1">
                        <div>Track Vibration: <span className="font-bold text-white">{pt.combined} g</span></div>
                        {pt.ratio && <div>Vibration vs Normal: <span className="text-[#A8BCD2] font-semibold">{pt.ratio}x</span></div>}
                        {pt.score != null && <div>Health Score: <span className="text-[#38BDF8] font-bold">{pt.score} / 100</span></div>}
                      </div>
                    )}
                    {mode === 'axes' && (
                      <div className="space-y-1">
                        <div className="text-[#A8BCD2] font-bold border-b border-[#2A313C] pb-0.5">Overall: {pt.combined} g</div>
                        <div className="text-[#EF4444]">Side-to-Side (X): {pt.rmsX != null ? `${pt.rmsX} g` : '—'}</div>
                        <div className="text-[#38BDF8]">Train Direction (Y): {pt.rmsY != null ? `${pt.rmsY} g` : '—'}</div>
                        <div className="text-[#34D399]">Up-Down Impact (Z): {pt.rmsZ != null ? `${pt.rmsZ} g` : '—'}</div>
                      </div>
                    )}
                    {mode === 'score' && (
                      <div>
                        <div>Track Health: <span className="font-bold text-[#A8BCD2]">{pt.score} / 100</span></div>
                        <div>Status: <span className="uppercase">{pt.status}</span></div>
                      </div>
                    )}
                    {mode === 'ratio' && (
                      <div>
                        <div>Level vs Normal: <span className="font-bold text-[#38BDF8]">{pt.ratio}x</span></div>
                        <div>Overall Vibration: {pt.combined} g</div>
                      </div>
                    )}
                  </div>
                );
              }
              return null;
            }}
          />

          {/* Reference lines */}
          {mode === 'combined' && warnThresholdG && (
            <ReferenceLine
              y={warnThresholdG}
              stroke="#F59E0B"
              strokeDasharray="4 4"
              strokeWidth={1.5}
              label={{
                value: `WARN (${warnThresholdG}g)`,
                fill: '#F59E0B',
                fontSize: 10,
                fontFamily: 'monospace',
                position: 'insideTopRight',
              }}
            />
          )}
          {mode === 'combined' && critThresholdG && (
            <ReferenceLine
              y={critThresholdG}
              stroke="#EF4444"
              strokeDasharray="4 4"
              strokeWidth={1.5}
              label={{
                value: `CRIT (${critThresholdG}g)`,
                fill: '#EF4444',
                fontSize: 10,
                fontFamily: 'monospace',
                position: 'insideTopRight',
              }}
            />
          )}

          {mode === 'score' && (
            <>
              <ReferenceLine y={50} stroke="#F59E0B" strokeDasharray="3 3" />
              <ReferenceLine y={0} stroke="#EF4444" strokeDasharray="3 3" />
            </>
          )}

          {/* Lines */}
          {mode === 'combined' && (
            <Line
              type="monotone"
              dataKey="combined"
              stroke="#A8BCD2"
              strokeWidth={2.5}
              dot={false}
              isAnimationActive={false}
            />
          )}

          {mode === 'axes' && (
            <>
              <Line
                type="monotone"
                dataKey="combined"
                stroke="#A8BCD2"
                strokeWidth={2.5}
                dot={false}
                name="Combined RMS"
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="rmsX"
                stroke="#EF4444"
                strokeWidth={1.5}
                dot={false}
                name="RMS X"
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="rmsY"
                stroke="#38BDF8"
                strokeWidth={1.5}
                dot={false}
                name="RMS Y"
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="rmsZ"
                stroke="#34D399"
                strokeWidth={1.5}
                dot={false}
                name="RMS Z"
                isAnimationActive={false}
              />
            </>
          )}

          {mode === 'score' && (
            <Line
              type="stepAfter"
              dataKey="score"
              stroke="#A8BCD2"
              strokeWidth={2.5}
              dot={false}
              isAnimationActive={false}
            />
          )}

          {mode === 'ratio' && (
            <Line
              type="monotone"
              dataKey="ratio"
              stroke="#38BDF8"
              strokeWidth={2}
              dot={false}
              isAnimationActive={false}
            />
          )}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
