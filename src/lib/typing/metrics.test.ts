import { computeAccuracy, computeWpm } from "./metrics";

describe("computeWpm", () => {
  it("returns 0 for non-positive duration", () => {
    expect(computeWpm(25, 0)).toBe(0);
    expect(computeWpm(25, -100)).toBe(0);
  });

  it("uses 5 chars per word and per-minute scaling", () => {
    // 25 chars = 5 words in 60s → 5 WPM
    expect(computeWpm(25, 60_000)).toBe(5);
  });
});

describe("computeAccuracy", () => {
  it("returns 100 for empty passage", () => {
    expect(computeAccuracy(0, 10)).toBe(100);
  });

  it("weights errors against passage length", () => {
    expect(computeAccuracy(50, 0)).toBe(100);
    expect(computeAccuracy(50, 50)).toBe(50);
  });
});
