import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { generateRoomCode } from "@/lib/rooms/code";
import type { MemberDocument, RoomDocument } from "@/lib/rooms/types";

const MAX_CREATE_ATTEMPTS = 12;

function normalizeRoomCode(code: string) {
  return code.trim().toUpperCase();
}

function roomRef(code: string) {
  return doc(db, "rooms", normalizeRoomCode(code));
}

function memberRef(code: string, uid: string) {
  return doc(db, "rooms", normalizeRoomCode(code), "members", uid);
}

export async function createRoom(
  hostId: string,
  hostLabel: string,
): Promise<{ code: string }> {
  for (let attempt = 0; attempt < MAX_CREATE_ATTEMPTS; attempt += 1) {
    const code = generateRoomCode();
    const r = roomRef(code);
    const hostMember = memberRef(code, hostId);

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(r);
        if (snap.exists()) {
          throw new Error("collision");
        }
        tx.set(r, {
          code,
          hostId,
          status: "lobby",
          createdAt: serverTimestamp(),
        });
        tx.set(hostMember, {
          label: hostLabel,
          joinedAt: serverTimestamp(),
        });
      });
      return { code };
    } catch (e) {
      if (e instanceof Error && e.message === "collision") {
        continue;
      }
      throw e;
    }
  }
  throw new Error("Could not create a room. Try again.");
}

export async function joinRoom(
  code: string,
  userId: string,
  label: string,
): Promise<void> {
  const r = await getDoc(roomRef(code));
  if (!r.exists()) {
    throw new Error("Room not found. Check the code or link.");
  }
  await setDoc(
    memberRef(code, userId),
    {
      label,
      joinedAt: serverTimestamp(),
    },
    { merge: true },
  );
}

/** Join only if not already a member (e.g. opening a shared link). */
export async function ensureInRoom(
  code: string,
  userId: string,
  label: string,
): Promise<void> {
  const r = await getDoc(roomRef(code));
  if (!r.exists()) {
    throw new Error("Room not found. Check the code or link.");
  }
  const m = await getDoc(memberRef(code, userId));
  if (m.exists()) {
    return;
  }
  await joinRoom(code, userId, label);
}

/** Remove self from the room. If you are the host, the whole room is deleted. */
export async function leaveRoom(code: string, userId: string): Promise<void> {
  const c = normalizeRoomCode(code);
  const rSnap = await getDoc(roomRef(c));
  if (!rSnap.exists()) {
    return;
  }
  const { hostId } = rSnap.data() as { hostId: string };

  if (hostId !== userId) {
    await deleteDoc(memberRef(c, userId));
    return;
  }

  const membersSnap = await getDocs(collection(db, "rooms", c, "members"));
  const batch = writeBatch(db);
  membersSnap.forEach((d) => {
    batch.delete(d.ref);
  });
  batch.delete(roomRef(c));
  await batch.commit();
}

/** Host removes another member from the room. */
export async function kickMember(
  code: string,
  hostId: string,
  targetUid: string,
): Promise<void> {
  const c = normalizeRoomCode(code);
  const rSnap = await getDoc(roomRef(c));
  if (!rSnap.exists()) {
    throw new Error("Room not found.");
  }
  const { hostId: roomHost } = rSnap.data() as { hostId: string };
  if (roomHost !== hostId) {
    throw new Error("Only the host can remove players.");
  }
  if (targetUid === hostId) {
    throw new Error("Use Leave room if you want to exit as host.");
  }
  await deleteDoc(memberRef(c, targetUid));
}

/** Listen for whether the current user's member doc exists (e.g. detect kick). */
export function subscribeToOwnMembership(
  code: string,
  uid: string,
  onNext: (exists: boolean) => void,
  onError?: (e: Error) => void,
): Unsubscribe {
  return onSnapshot(
    memberRef(code, uid),
    (snap) => onNext(snap.exists()),
    (e) => onError?.(e as Error),
  );
}

export function subscribeToRoom(
  code: string,
  onNext: (room: RoomDocument | null) => void,
  onError?: (e: Error) => void,
): Unsubscribe {
  return onSnapshot(
    roomRef(code),
    (snap) => {
      if (!snap.exists()) {
        onNext(null);
        return;
      }
      onNext(snap.data() as RoomDocument);
    },
    (e) => onError?.(e as Error),
  );
}

export function subscribeToMembers(
  code: string,
  onNext: (members: Record<string, MemberDocument>) => void,
  onError?: (e: Error) => void,
): Unsubscribe {
  const col = collection(db, "rooms", normalizeRoomCode(code), "members");
  return onSnapshot(
    col,
    (snap) => {
      const out: Record<string, MemberDocument> = {};
      snap.forEach((d) => {
        out[d.id] = d.data() as MemberDocument;
      });
      onNext(out);
    },
    (e) => onError?.(e as Error),
  );
}
