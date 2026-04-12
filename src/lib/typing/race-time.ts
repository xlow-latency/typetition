import type { RoomDocument } from "@/lib/rooms/types";

export const DEFAULT_COUNTDOWN_MS = 3000;

/** Milliseconds when typing starts, or null if the race has not been configured. */
export function getRaceStartMs(room: RoomDocument): number | null {
  if (!room.countdownStartedAt || room.countdownDurationMs == null) {
    return null;
  }
  return room.countdownStartedAt.toMillis() + room.countdownDurationMs;
}

/** True while the countdown should run. False if schedule isn't loaded yet (avoid flashing “0”). */
export function isBeforeRaceStart(room: RoomDocument, nowMs: number): boolean {
  const start = getRaceStartMs(room);
  if (start == null) return false;
  return nowMs < start;
}

export function isRaceTypingPhase(
  room: RoomDocument,
  nowMs: number,
): boolean {
  if (room.status !== "racing") return false;
  const start = getRaceStartMs(room);
  if (start == null) return false;
  return nowMs >= start;
}
