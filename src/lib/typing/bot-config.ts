import type { MemberDocument } from "@/lib/rooms/types";

export const BOT_TARGET_WPM_MIN = 25;
export const BOT_TARGET_WPM_MAX = 130;
export const BOT_TARGET_ACCURACY_MIN = 70;
export const BOT_TARGET_ACCURACY_MAX = 100;

export function clampBotTargetWpm(n: number): number {
  return Math.min(
    BOT_TARGET_WPM_MAX,
    Math.max(BOT_TARGET_WPM_MIN, Math.round(n)),
  );
}

export function clampBotTargetAccuracy(n: number): number {
  return Math.min(
    BOT_TARGET_ACCURACY_MAX,
    Math.max(BOT_TARGET_ACCURACY_MIN, Math.round(n)),
  );
}

/** Short label for lobby / racer list. */
export function formatBotPresetSummary(
  m: Pick<MemberDocument, "botTargetWpm" | "botTargetAccuracy">,
): string {
  if (
    typeof m.botTargetWpm === "number" &&
    Number.isFinite(m.botTargetWpm) &&
    typeof m.botTargetAccuracy === "number" &&
    Number.isFinite(m.botTargetAccuracy)
  ) {
    return `${m.botTargetWpm} WPM · ${m.botTargetAccuracy}% acc`;
  }
  return "Random speed";
}
