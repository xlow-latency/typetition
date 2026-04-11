import { generateRoomCode, obscuredRoomCode, parseJoinInput } from "./code";

describe("obscuredRoomCode", () => {
  it("masks with asterisks matching length (min 8)", () => {
    expect(obscuredRoomCode("AB")).toBe("********");
    expect(obscuredRoomCode("12345678")).toBe("********");
  });
});

describe("generateRoomCode", () => {
  it("returns a fixed-length uppercase code", () => {
    const code = generateRoomCode();
    expect(code).toHaveLength(8);
    expect(code).toMatch(/^[2-9A-HJ-NP-Z]+$/);
  });
});

describe("parseJoinInput", () => {
  it("normalizes a raw code", () => {
    expect(parseJoinInput("  abcd-12-34  ")).toBe("ABCD1234");
  });

  it("extracts code from a path-only URL", () => {
    expect(parseJoinInput("/room/XYZ89ABC")).toBe("XYZ89ABC");
  });

  it("extracts code from a full https URL", () => {
    expect(parseJoinInput("https://typetition.app/room/HELLO123")).toBe(
      "HELLO123",
    );
  });

  it("extracts code from URL without protocol", () => {
    expect(parseJoinInput("typetition.app/room/MYCODE12")).toBe("MYCODE12");
  });

  it("returns empty string for empty input", () => {
    expect(parseJoinInput("   ")).toBe("");
  });
});
