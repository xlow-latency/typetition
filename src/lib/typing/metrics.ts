/** Gross WPM: standard 5 characters = 1 word, time in minutes. */
export function computeWpm(charCount: number, durationMs: number): number {
  if (durationMs <= 0) return 0;
  const words = charCount / 5;
  const minutes = durationMs / 60_000;
  return Math.round(words / minutes);
}

/**
 * Accuracy when the race is complete: correct characters are the passage length;
 * extra wrong keys are `errorCount`.
 */
export function computeAccuracy(passageLength: number, errorCount: number): number {
  if (passageLength <= 0) return 100;
  const denom = passageLength + Math.max(0, errorCount);
  return Math.round((100 * passageLength) / denom);
}
