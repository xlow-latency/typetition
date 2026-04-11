import type { RoomDocument } from "@/lib/rooms/types";
import {
  DEFAULT_COUNTDOWN_MS,
  getRaceStartMs,
  isBeforeRaceStart,
  isRaceTypingPhase,
} from "./race-time";

function mockRoom(overrides: Partial<RoomDocument>): RoomDocument {
  return {
    code: "ABCD1234",
    hostId: "h",
    status: "racing",
    createdAt: {} as RoomDocument["createdAt"],
    expireAt: {} as RoomDocument["expireAt"],
    countdownStartedAt: {
      toMillis: () => 1_000_000,
    } as RoomDocument["countdownStartedAt"],
    countdownDurationMs: DEFAULT_COUNTDOWN_MS,
    ...overrides,
  };
}

describe("getRaceStartMs", () => {
  it("returns null when countdown fields missing", () => {
    const room = mockRoom({
      countdownStartedAt: undefined,
      countdownDurationMs: undefined,
    });
    expect(getRaceStartMs(room)).toBeNull();
  });

  it("sums start + duration", () => {
    const room = mockRoom({});
    expect(getRaceStartMs(room)).toBe(1_000_000 + DEFAULT_COUNTDOWN_MS);
  });
});

describe("isBeforeRaceStart", () => {
  it("is false when countdown fields are missing (no bogus countdown)", () => {
    const room = mockRoom({
      countdownStartedAt: undefined,
      countdownDurationMs: undefined,
    });
    expect(isBeforeRaceStart(room, 1_000_000)).toBe(false);
  });

  it("is true before computed start", () => {
    const room = mockRoom({});
    expect(isBeforeRaceStart(room, 1_000_000)).toBe(true);
  });

  it("is false at or after start", () => {
    const room = mockRoom({});
    const start = 1_000_000 + DEFAULT_COUNTDOWN_MS;
    expect(isBeforeRaceStart(room, start)).toBe(false);
  });
});

describe("isRaceTypingPhase", () => {
  it("is false when not racing", () => {
    const room = mockRoom({ status: "lobby" });
    expect(isRaceTypingPhase(room, 9_999_999)).toBe(false);
  });

  it("is true after start when racing", () => {
    const room = mockRoom({});
    const start = 1_000_000 + DEFAULT_COUNTDOWN_MS;
    expect(isRaceTypingPhase(room, start)).toBe(true);
  });
});
