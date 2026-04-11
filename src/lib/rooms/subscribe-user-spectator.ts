import { doc, onSnapshot, type Unsubscribe } from "firebase/firestore";
import { db } from "@/lib/firebase";

function normalizeRoomCode(code: string) {
  return code.trim().toUpperCase();
}

/** Listen for whether the current user's spectator doc exists (lobby + watch presence). */
export function subscribeToOwnSpectator(
  code: string,
  uid: string,
  onNext: (exists: boolean) => void,
  onError?: (e: Error) => void,
): Unsubscribe {
  const c = normalizeRoomCode(code);
  return onSnapshot(
    doc(db, "rooms", c, "spectators", uid),
    (snap) => onNext(snap.exists()),
    (e) => onError?.(e as Error),
  );
}
