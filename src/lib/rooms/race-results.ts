import { computeAccuracy } from "@/lib/typing/metrics";
import type { MemberDocument, RaceResultRow } from "@/lib/rooms/types";

/** Leaderboard rows — same ordering as the results UI (WPM, accuracy, label). */
export function computeRaceResultRows(
  passageLen: number,
  members: Record<string, MemberDocument>,
): RaceResultRow[] {
  const rows: RaceResultRow[] = Object.entries(members).map(([uid, m]) => {
    const wpm = m.wpm ?? 0;
    const accuracy =
      m.accuracy ??
      (passageLen > 0
        ? computeAccuracy(passageLen, m.errorCount ?? 0)
        : 100);
    return {
      uid,
      label: m.label,
      wpm,
      accuracy,
      rank: 0,
    };
  });
  rows.sort((a, b) => {
    if (b.wpm !== a.wpm) return b.wpm - a.wpm;
    if (b.accuracy !== a.accuracy) return b.accuracy - a.accuracy;
    return a.label.localeCompare(b.label);
  });
  rows.forEach((r, i) => {
    r.rank = i + 1;
  });
  return rows;
}
