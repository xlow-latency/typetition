const CODE_LEN = 8;

/** Masked code for non-hosts (e.g. ********) — same length as the real code. */
export function obscuredRoomCode(code: string): string {
  const n = Math.max(code.length, CODE_LEN);
  return "*".repeat(n);
}
/** Uppercase letters and digits; excludes 0, O, 1, I, L for readability */
const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

export function generateRoomCode(): string {
  const out: string[] = [];
  const len = CODE_ALPHABET.length;
  for (let i = 0; i < CODE_LEN; i += 1) {
    const j = Math.floor(Math.random() * len);
    out.push(CODE_ALPHABET[j]!);
  }
  return out.join("");
}

/** Normalize user input or pasted URL to a room code (uppercase, strip noise). */
export function parseJoinInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";

  if (trimmed.startsWith("/")) {
    const segments = trimmed.split("/").filter(Boolean);
    const roomIdx = segments.findIndex((s) => s.toLowerCase() === "room");
    if (roomIdx >= 0 && segments[roomIdx + 1]) {
      return normalizeCodeSegment(segments[roomIdx + 1]!);
    }
  }

  try {
    const asUrl = trimmed.includes("://")
      ? new URL(trimmed)
      : new URL(`https://${trimmed}`);
    const segments = asUrl.pathname.split("/").filter(Boolean);
    const roomIdx = segments.findIndex((s) => s.toLowerCase() === "room");
    if (roomIdx >= 0 && segments[roomIdx + 1]) {
      return normalizeCodeSegment(segments[roomIdx + 1]!);
    }
    if (segments.length >= 1) {
      return normalizeCodeSegment(segments[segments.length - 1]!);
    }
  } catch {
    // not a URL; fall through
  }

  return normalizeCodeSegment(trimmed);
}

function normalizeCodeSegment(s: string): string {
  return s.replace(/[^a-z0-9]/gi, "").toUpperCase();
}
