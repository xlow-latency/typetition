import { ROOM_TTL_MS, expireAtFromNow } from "./ttl";

describe("expireAtFromNow", () => {
  it("is about ROOM_TTL_MS ahead of now", () => {
    const before = Date.now();
    const t = expireAtFromNow();
    const after = Date.now();
    const ms = t.toMillis();
    expect(ms).toBeGreaterThanOrEqual(before + ROOM_TTL_MS - 50);
    expect(ms).toBeLessThanOrEqual(after + ROOM_TTL_MS + 50);
  });
});
