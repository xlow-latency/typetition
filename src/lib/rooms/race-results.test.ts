import type { MemberDocument } from "@/lib/rooms/types";
import { computeRaceResultRows } from "./race-results";

function m(partial: Partial<MemberDocument> & Pick<MemberDocument, "label">): MemberDocument {
  return {
    joinedAt: {} as MemberDocument["joinedAt"],
    expireAt: {} as MemberDocument["expireAt"],
    ...partial,
  };
}

describe("computeRaceResultRows", () => {
  it("ranks by WPM then accuracy then label", () => {
    const members: Record<string, MemberDocument> = {
      a: m({ label: "Zed", wpm: 40, accuracy: 100 }),
      b: m({ label: "Amy", wpm: 50, accuracy: 90 }),
      c: m({ label: "Bob", wpm: 50, accuracy: 95 }),
    };
    const rows = computeRaceResultRows(10, members);
    expect(rows.map((r) => r.uid)).toEqual(["c", "b", "a"]);
    expect(rows[0]?.rank).toBe(1);
    expect(rows[2]?.rank).toBe(3);
  });
});
