import {
  generateTypingBotUid,
  isTypingBotUid,
  TYPING_BOT_UID_PREFIX,
} from "@/lib/typing/bot-ids";

describe("bot-ids", () => {
  it("isTypingBotUid recognizes prefix", () => {
    expect(isTypingBotUid(`${TYPING_BOT_UID_PREFIX}a`)).toBe(true);
    expect(isTypingBotUid("user-real-uid")).toBe(false);
  });

  it("generateTypingBotUid produces unique typbot ids", () => {
    const a = generateTypingBotUid();
    const b = generateTypingBotUid();
    expect(isTypingBotUid(a)).toBe(true);
    expect(a).not.toBe(b);
  });
});
