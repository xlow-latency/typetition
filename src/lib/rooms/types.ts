import type { Timestamp } from "firebase/firestore";

export type RoomStatus = "lobby" | "racing" | "done";

/** Frozen at race end so results stay visible after members leave. */
export type RaceResultRow = {
  uid: string;
  label: string;
  wpm: number;
  accuracy: number;
  rank: number;
};

/** One snapshot of live stats while racing (ms from typing phase start). */
export type PerformanceSample = {
  offsetMs: number;
  wpm: number;
  accuracy: number;
};

export type RoomDocument = {
  code: string;
  hostId: string;
  status: RoomStatus;
  createdAt: Timestamp;
  /** Firestore TTL field - delete document after this time (typically ~5 days after create). */
  expireAt: Timestamp;
  /** Set when the host starts the race. */
  passageText?: string;
  countdownStartedAt?: Timestamp;
  countdownDurationMs?: number;
  endedAt?: Timestamp;
  /** Written when status becomes `done`; used for leaderboard after member docs are removed. */
  resultsSnapshot?: RaceResultRow[];
  /**
   * Copied from member docs when the race ends so charts work after members leave.
   * Key = member uid.
   */
  performanceSeriesByUid?: Record<string, PerformanceSample[]>;
};

/**
 * Lobby + live-race presence under `rooms/{code}/spectators/{uid}`.
 * Not a race participant until the host admits (member doc).
 */
export type SpectatorDocument = {
  label: string;
  joinedAt: Timestamp;
  expireAt: Timestamp;
};

export type MemberDocument = {
  label: string;
  joinedAt: Timestamp;
  /** Same retention as the room; TTL on `members` cleans up if the room doc is already gone. */
  expireAt: Timestamp;
  /** Correct prefix length into `passageText` (0 .. length). */
  typedIndex?: number;
  /** Wrong keypresses while racing (does not advance index). */
  errorCount?: number;
  finishedAt?: Timestamp;
  wpm?: number;
  accuracy?: number;
  /**
   * Synthetic bot members only (`typbot_*`). Set when the host adds a custom bot;
   * omitted for random bots (speed/accuracy come from the bot id).
   */
  botTargetWpm?: number;
  botTargetAccuracy?: number;
  /** Throttled samples during the race; copied to the room doc when the race finishes. */
  performanceSamples?: PerformanceSample[];
};
