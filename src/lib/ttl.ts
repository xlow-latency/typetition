import { Timestamp } from "firebase/firestore";

/** Wall-clock retention for Firestore TTL (5 days). */
export const ROOM_TTL_MS = 5 * 24 * 60 * 60 * 1000;

export function expireAtFromNow(): Timestamp {
  return Timestamp.fromMillis(Date.now() + ROOM_TTL_MS);
}
