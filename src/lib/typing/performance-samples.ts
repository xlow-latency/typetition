import type { MemberDocument, PerformanceSample, RoomDocument } from "@/lib/rooms/types";
import { computeAccuracy, computeWpm } from "@/lib/typing/metrics";

export const MAX_PERFORMANCE_SAMPLES = 180;

export function appendPerformanceSample(
  prev: PerformanceSample[] | undefined,
  sample: PerformanceSample,
  max = MAX_PERFORMANCE_SAMPLES,
): PerformanceSample[] {
  const next = [...(prev ?? []), sample];
  if (next.length <= max) return next;
  return next.slice(-max);
}

export function buildPerformanceSample(
  raceStartMs: number,
  typedIndex: number,
  errorCount: number,
  nowMs = Date.now(),
): PerformanceSample {
  const offsetMs = Math.max(0, nowMs - raceStartMs);
  const elapsed = Math.max(1, offsetMs);
  const wpm = computeWpm(typedIndex, elapsed);
  const accuracy =
    typedIndex <= 0 ? 100 : computeAccuracy(typedIndex, errorCount);
  return { offsetMs, wpm, accuracy };
}

/**
 * Prefer room snapshot after finalize; otherwise live member docs (e.g. race just ended).
 */
/** Coerce Firestore / loose JSON into finite numbers so chart math never sees NaN. */
export function normalizePerformanceSample(
  raw: Partial<PerformanceSample> | Record<string, unknown>,
): PerformanceSample {
  const offsetMs = Math.max(0, Number(raw.offsetMs) || 0);
  const wpm = Math.max(0, Number(raw.wpm) || 0);
  const accRaw = Number(raw.accuracy);
  const accuracy = Number.isFinite(accRaw)
    ? Math.min(100, Math.max(0, accRaw))
    : 100;
  return { offsetMs, wpm, accuracy };
}

export function normalizePerformanceSeries(
  samples: PerformanceSample[] | undefined,
): PerformanceSample[] {
  if (!samples?.length) return [];
  return samples.map((s) => normalizePerformanceSample(s));
}

/** SVG polylines need ≥2 points; older data may only store the final snapshot. */
export function ensureChartSamples(raw: PerformanceSample[]): PerformanceSample[] {
  const s = normalizePerformanceSeries(raw);
  if (s.length === 0) return [];
  if (s.length >= 2) return s;
  const only = s[0];
  const start: PerformanceSample = { offsetMs: 0, wpm: 0, accuracy: 100 };
  if (only.offsetMs > 0) {
    return [start, only];
  }
  return [
    start,
    {
      ...only,
      offsetMs: Math.max(1, Math.round(only.offsetMs + 1)),
    },
  ];
}

export function getPerformanceSeriesMap(
  room: RoomDocument,
  members: Record<string, MemberDocument>,
): Record<string, PerformanceSample[]> {
  const snap = room.performanceSeriesByUid;
  if (snap && Object.keys(snap).length > 0) {
    const out: Record<string, PerformanceSample[]> = {};
    for (const [uid, arr] of Object.entries(snap)) {
      const norm = normalizePerformanceSeries(arr as PerformanceSample[]);
      if (norm.length) out[uid] = norm;
    }
    if (Object.keys(out).length > 0) return out;
  }
  const out: Record<string, PerformanceSample[]> = {};
  for (const [uid, m] of Object.entries(members)) {
    const norm = normalizePerformanceSeries(m.performanceSamples);
    if (norm.length) out[uid] = norm;
  }
  return out;
}
