/** Short passages for Phase 1 races (public domain or original). */
export const TYPING_PASSAGES: string[] = [
  "The quick brown fox jumps over the lazy dog.",
  "Typing fast is fun when friends are racing with you.",
  "Ship small features often and learn from real play.",
  "Clear code beats clever code on teams that grow.",
  "Practice daily and track progress over many weeks.",
];

export function pickRandomPassage(): string {
  const i = Math.floor(Math.random() * TYPING_PASSAGES.length);
  return TYPING_PASSAGES[i] ?? TYPING_PASSAGES[0];
}
