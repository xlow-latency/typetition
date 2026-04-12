import type { MemberDocument } from "@/lib/rooms/types";
import {
  BOT_TARGET_ACCURACY_MAX,
  BOT_TARGET_ACCURACY_MIN,
  BOT_TARGET_WPM_MAX,
  BOT_TARGET_WPM_MIN,
} from "@/lib/typing/bot-config";
import { computeAccuracy, computeWpm } from "@/lib/typing/metrics";

/** Deterministic 0..1 from any string (stable per bot id). */
export function hash01(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 2 ** 32;
}

/** Target gross WPM for a random bot in roughly the “human practice” band. */
export function randomBotWpmFromId(botUid: string): number {
  const h = hash01(botUid);
  return Math.round(42 + h * 53);
}

/**
 * WPM used for pacing: host-set targets on custom bots, otherwise derived from id.
 */
export function effectiveBotWpm(
  botUid: string,
  member: Pick<MemberDocument, "botTargetWpm">,
): number {
  if (
    typeof member.botTargetWpm === "number" &&
    Number.isFinite(member.botTargetWpm)
  ) {
    return Math.min(
      BOT_TARGET_WPM_MAX,
      Math.max(BOT_TARGET_WPM_MIN, Math.round(member.botTargetWpm)),
    );
  }
  const r = randomBotWpmFromId(botUid);
  return Math.min(BOT_TARGET_WPM_MAX, Math.max(BOT_TARGET_WPM_MIN, r));
}

/**
 * Maps desired final accuracy % to per-event mistype probability (see typing metrics).
 * Random bots use ~2% mistypes (~98% accuracy on longer passages).
 */
export function mistypeProbabilityFromTargetAccuracy(targetAccuracy: number): number {
  const a = Math.min(
    BOT_TARGET_ACCURACY_MAX,
    Math.max(BOT_TARGET_ACCURACY_MIN, Math.round(targetAccuracy)),
  );
  if (a >= 100) return 0;
  return Math.min(0.35, Math.max(0, (100 - a) / 100));
}

/** Random-bot default mistype rate (~2%). */
const RANDOM_BOT_MISTYPE_P = 0.02;

/**
 * Whether this keystroke attempt is wrong. Keyed by cumulative keystroke step
 * (not passage index) so retries after a mistake are re-rolled; otherwise a
 * position that hashed to “mistype” would never advance.
 */
export function shouldBotMistype(
  botUid: string,
  keystrokeStep: number,
  member: Pick<MemberDocument, "botTargetAccuracy">,
): boolean {
  const p =
    typeof member.botTargetAccuracy === "number" &&
    Number.isFinite(member.botTargetAccuracy)
      ? mistypeProbabilityFromTargetAccuracy(member.botTargetAccuracy)
      : RANDOM_BOT_MISTYPE_P;
  return hash01(`${botUid}:err:${keystrokeStep}`) < p;
}

export function msPerCharFromWpm(wpm: number): number {
  const safe = Math.max(1, wpm);
  return 60000 / (safe * 5);
}

/** Slight jitter so bots don't look perfectly metronomic. */
export function botMsForNextKey(botUid: string, stepIndex: number, baseMs: number): number {
  const j = 0.88 + hash01(`${botUid}:key:${stepIndex}`) * 0.24;
  return baseMs * j;
}

export function computeBotFinishStats(
  passageLen: number,
  errorCount: number,
  raceStartMs: number,
  finishedAtMs: number,
): { wpm: number; accuracy: number } {
  const duration = Math.max(1, finishedAtMs - raceStartMs);
  const wpm = computeWpm(passageLen, duration);
  const accuracy = computeAccuracy(passageLen, errorCount);
  return { wpm, accuracy };
}
