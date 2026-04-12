"use client";

import { useMemo } from "react";
import type { PerformanceSample, RaceResultRow } from "@/lib/rooms/types";
import { ensureChartSamples } from "@/lib/typing/performance-samples";

const COLORS = [
  "#059669",
  "#2563eb",
  "#d97706",
  "#dc2626",
  "#7c3aed",
  "#db2777",
  "#0d9488",
  "#4f46e5",
] as const;

const VB_W = 640;
const PAD_L = 44;
const PAD_R = 12;
const PAD_T = 8;
const PAD_B = 40;
const WPM_H = 156;
/** Vertical breathing room between the WPM and accuracy panels. */
const GAP = 52;
const ACC_H = 128;
const INNER_W = VB_W - PAD_L - PAD_R;
const VB_H = PAD_T + WPM_H + GAP + ACC_H + PAD_B;

function wpmPolylinePoints(
  samples: PerformanceSample[],
  maxX: number,
  maxWpm: number,
  wpmTop: number,
): string {
  if (samples.length === 0) return "";
  const spanX = Math.max(1, maxX);
  const spanY = Math.max(1, maxWpm);
  return samples
    .map((s) => {
      const ox = Number(s.offsetMs) || 0;
      const w = Number(s.wpm) || 0;
      const x = PAD_L + (Math.min(ox, spanX) / spanX) * INNER_W;
      const y = wpmTop + WPM_H - (w / spanY) * WPM_H;
      return `${x},${y}`;
    })
    .join(" ");
}

function accPolylinePoints(
  samples: PerformanceSample[],
  maxX: number,
  minAcc: number,
  maxAcc: number,
  accTop: number,
): string {
  if (samples.length === 0) return "";
  const spanX = Math.max(1, maxX);
  const spanY = Math.max(1e-6, maxAcc - minAcc);
  return samples
    .map((s) => {
      const ox = Number(s.offsetMs) || 0;
      const a = Number(s.accuracy) || 0;
      const x = PAD_L + (Math.min(ox, spanX) / spanX) * INNER_W;
      const y =
        accTop +
        ACC_H -
        ((a - minAcc) / spanY) * ACC_H;
      return `${x},${y}`;
    })
    .join(" ");
}

type RacePerformanceChartProps = {
  rows: RaceResultRow[];
  seriesByUid: Record<string, PerformanceSample[]>;
};

export function RacePerformanceChart({
  rows,
  seriesByUid,
}: RacePerformanceChartProps) {
  const { maxX, maxWpm, minAcc, maxAcc, seriesList } = useMemo(() => {
    let maxX = 1;
    let maxWpm = 40;
    let minAcc = 100;
    let maxAcc = 100;
    const list: { uid: string; label: string; samples: PerformanceSample[] }[] =
      [];
    for (const r of rows) {
      const samples = seriesByUid[r.uid];
      if (!samples?.length) continue;
      const chartSamples = ensureChartSamples(samples);
      list.push({ uid: r.uid, label: r.label, samples: chartSamples });
      for (const s of chartSamples) {
        const ox = Number(s.offsetMs) || 0;
        const w = Number(s.wpm) || 0;
        const a = Number(s.accuracy);
        const accN = Number.isFinite(a) ? a : 100;
        maxX = Math.max(maxX, ox);
        maxWpm = Math.max(maxWpm, w);
        minAcc = Math.min(minAcc, accN);
        maxAcc = Math.max(maxAcc, accN);
      }
    }
    maxWpm = Math.max(maxWpm * 1.08, 45);
    minAcc = Math.max(50, Math.floor(minAcc - 5));
    maxAcc = Math.min(100, Math.ceil(maxAcc + 2));
    if (minAcc >= maxAcc) minAcc = Math.max(50, maxAcc - 10);
    return { maxX, maxWpm, minAcc, maxAcc, seriesList: list };
  }, [rows, seriesByUid]);

  const wpmTop = PAD_T;
  const accTop = PAD_T + WPM_H + GAP;
  const axisY = VB_H - 12;

  if (seriesList.length === 0) {
    return null;
  }

  const wpmTicks = 4;

  return (
    <div className="w-full min-w-0 space-y-2">
      <p className="text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
        Performance over time
      </p>
      <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 p-3 dark:border-zinc-800 dark:bg-zinc-900/50">
        <svg
          viewBox={`0 0 ${VB_W} ${VB_H}`}
          className="h-auto w-full max-w-full"
          role="img"
          aria-label="Line charts of gross WPM and accuracy versus time for each racer"
        >
          <title>Performance over time</title>
          <text
            x={PAD_L}
            y={wpmTop + 11}
            className="fill-zinc-700 text-[11px] font-medium dark:fill-zinc-200"
          >
            Gross WPM
          </text>
          {Array.from({ length: wpmTicks + 1 }, (_, i) => {
            const v = Math.round((maxWpm * i) / wpmTicks);
            const y = wpmTop + WPM_H - (i / wpmTicks) * WPM_H;
            return (
              <g key={`wpm-grid-${i}`}>
                <line
                  x1={PAD_L}
                  y1={y}
                  x2={PAD_L + INNER_W}
                  y2={y}
                  className="stroke-zinc-200 dark:stroke-zinc-700"
                  strokeWidth={0.5}
                />
                <text
                  x={PAD_L - 6}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-zinc-500 text-[9px] dark:fill-zinc-500"
                >
                  {v}
                </text>
              </g>
            );
          })}

          {seriesList.map(({ uid, samples }, idx) => {
            const pts = wpmPolylinePoints(samples, maxX, maxWpm, wpmTop);
            if (!pts) return null;
            const color = COLORS[idx % COLORS.length];
            return (
              <polyline
                key={`wpm-${uid}`}
                fill="none"
                stroke={color}
                strokeWidth={2.5}
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
                points={pts}
                style={{ stroke: color, fill: "none" }}
              />
            );
          })}

          <text
            x={PAD_L}
            y={accTop + 11}
            className="fill-zinc-700 text-[11px] font-medium dark:fill-zinc-200"
          >
            Accuracy %
          </text>
          {[0, 1, 2, 3, 4].map((i) => {
            const v = Math.round(minAcc + ((maxAcc - minAcc) * (4 - i)) / 4);
            const y = accTop + (i / 4) * ACC_H;
            return (
              <g key={`acc-grid-${i}`}>
                <line
                  x1={PAD_L}
                  y1={y}
                  x2={PAD_L + INNER_W}
                  y2={y}
                  className="stroke-zinc-200 dark:stroke-zinc-700"
                  strokeWidth={0.5}
                />
                <text
                  x={PAD_L - 6}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-zinc-500 text-[9px] dark:fill-zinc-500"
                >
                  {v}
                </text>
              </g>
            );
          })}

          {seriesList.map(({ uid, samples }, idx) => {
            const pts = accPolylinePoints(
              samples,
              maxX,
              minAcc,
              maxAcc,
              accTop,
            );
            if (!pts) return null;
            const color = COLORS[idx % COLORS.length];
            return (
              <polyline
                key={`acc-${uid}`}
                fill="none"
                stroke={color}
                strokeWidth={2.5}
                strokeLinejoin="round"
                strokeLinecap="round"
                opacity={0.95}
                vectorEffect="non-scaling-stroke"
                points={pts}
                style={{ stroke: color, fill: "none" }}
              />
            );
          })}

          {[0, 1, 2, 3, 4, 5].map((i) => {
            const t = (maxX * i) / 5;
            const x = PAD_L + (i / 5) * INNER_W;
            return (
              <text
                key={`time-${i}`}
                x={x}
                y={axisY}
                textAnchor="middle"
                className="fill-zinc-500 text-[9px] dark:fill-zinc-500"
              >
                {(t / 1000).toFixed(0)}s
              </text>
            );
          })}
          <text
            x={PAD_L + INNER_W / 2}
            y={VB_H - 2}
            textAnchor="middle"
            className="fill-zinc-500 text-[10px] dark:fill-zinc-400"
          >
            Time
          </text>
        </svg>
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-zinc-200 pt-3 text-xs dark:border-zinc-700">
          {seriesList.map(({ uid, label }, idx) => (
            <li
              key={uid}
              className="flex items-center gap-1.5 text-zinc-700 dark:text-zinc-300"
            >
              <span
                className="inline-block h-2 w-4 shrink-0 rounded-sm"
                style={{ backgroundColor: COLORS[idx % COLORS.length] }}
              />
              <span className="min-w-0 break-words">{label}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
