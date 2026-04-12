import {
  botMsForNextKey,
  computeBotFinishStats,
  effectiveBotWpm,
  hash01,
  mistypeProbabilityFromTargetAccuracy,
  randomBotWpmFromId,
  shouldBotMistype,
} from "@/lib/typing/bot-runtime";

describe("bot-runtime", () => {
  it("hash01 is stable", () => {
    expect(hash01("typbot_abc")).toBe(hash01("typbot_abc"));
    expect(hash01("typbot_abc")).not.toBe(hash01("typbot_abd"));
  });

  it("randomBotWpmFromId stays in range before clamp", () => {
    for (let i = 0; i < 20; i += 1) {
      const w = randomBotWpmFromId(`typbot_${i}`);
      expect(w).toBeGreaterThanOrEqual(42);
      expect(w).toBeLessThanOrEqual(95);
    }
  });

  it("effectiveBotWpm uses member targets when set", () => {
    expect(
      effectiveBotWpm("typbot_x", { botTargetWpm: 60 }),
    ).toBe(60);
    expect(effectiveBotWpm("typbot_x", {})).toBeGreaterThanOrEqual(25);
  });

  it("mistypeProbabilityFromTargetAccuracy scales with accuracy", () => {
    expect(mistypeProbabilityFromTargetAccuracy(100)).toBe(0);
    expect(mistypeProbabilityFromTargetAccuracy(90)).toBeCloseTo(0.1);
    expect(mistypeProbabilityFromTargetAccuracy(70)).toBeCloseTo(0.3);
  });

  it("computeBotFinishStats matches passage-based metrics", () => {
    const { wpm, accuracy } = computeBotFinishStats(100, 4, 0, 60_000);
    expect(wpm).toBe(20);
    expect(accuracy).toBe(96);
  });

  it("shouldBotMistype is deterministic per keystroke step", () => {
    const m = {};
    expect(shouldBotMistype("typbot_x", 42, m)).toBe(
      shouldBotMistype("typbot_x", 42, m),
    );
  });

  it("shouldBotMistype varies by keystroke step (not one fixed outcome per race)", () => {
    const m = {};
    let foundAdjacentMismatch = false;
    for (let i = 0; i < 400; i += 1) {
      if (
        shouldBotMistype("typbot_x", i, m) !== shouldBotMistype("typbot_x", i + 1, m)
      ) {
        foundAdjacentMismatch = true;
        break;
      }
    }
    expect(foundAdjacentMismatch).toBe(true);
  });

  it("botMsForNextKey stays near base", () => {
    const base = 200;
    for (let i = 0; i < 10; i += 1) {
      const ms = botMsForNextKey("typbot_x", i, base);
      expect(ms).toBeGreaterThanOrEqual(base * 0.88);
      expect(ms).toBeLessThanOrEqual(base * 1.12);
    }
  });
});
