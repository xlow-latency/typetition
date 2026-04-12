import {
  appendPerformanceSample,
  buildPerformanceSample,
  ensureChartSamples,
  getPerformanceSeriesMap,
  normalizePerformanceSample,
} from "@/lib/typing/performance-samples";
import type { RoomDocument } from "@/lib/rooms/types";

describe("performance-samples", () => {
  it("appendPerformanceSample caps length", () => {
    let acc: { offsetMs: number; wpm: number; accuracy: number }[] = [];
    for (let i = 0; i < 250; i += 1) {
      acc = appendPerformanceSample(acc, {
        offsetMs: i * 100,
        wpm: i,
        accuracy: 90,
      }, 50);
    }
    expect(acc.length).toBe(50);
    expect(acc[acc.length - 1].offsetMs).toBe(249 * 100);
  });

  it("buildPerformanceSample uses elapsed for wpm", () => {
    const s = buildPerformanceSample(1000, 10, 1, 4000);
    expect(s.offsetMs).toBe(3000);
    expect(s.wpm).toBeGreaterThan(0);
    expect(s.accuracy).toBeLessThanOrEqual(100);
  });

  it("normalizePerformanceSample avoids NaN from missing fields", () => {
    expect(normalizePerformanceSample({ offsetMs: 100 })).toEqual({
      offsetMs: 100,
      wpm: 0,
      accuracy: 100,
    });
  });

  it("ensureChartSamples adds a start point when only one sample exists", () => {
    const out = ensureChartSamples([
      { offsetMs: 12000, wpm: 50, accuracy: 95 },
    ]);
    expect(out.length).toBe(2);
    expect(out[0].offsetMs).toBe(0);
    expect(out[1].wpm).toBe(50);
  });

  it("getPerformanceSeriesMap coerces room snapshot", () => {
    const room = {
      performanceSeriesByUid: {
        u1: [{ offsetMs: 500, wpm: undefined, accuracy: 98 } as never],
      },
    } as unknown as RoomDocument;
    const map = getPerformanceSeriesMap(room, {});
    expect(map.u1?.[0].wpm).toBe(0);
    expect(map.u1?.[0].offsetMs).toBe(500);
  });
});
