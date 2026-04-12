/** Synthetic member ids for host-added typing bots (never Firebase Auth uids). */
export const TYPING_BOT_UID_PREFIX = "typbot_" as const;

export function isTypingBotUid(uid: string): boolean {
  return uid.startsWith(TYPING_BOT_UID_PREFIX);
}

export function generateTypingBotUid(): string {
  const id =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().replace(/-/g, "")
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  return `${TYPING_BOT_UID_PREFIX}${id}`;
}
