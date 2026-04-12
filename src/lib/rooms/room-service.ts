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
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { generateRoomCode } from "@/lib/rooms/code";
import type {
  MemberDocument,
  PerformanceSample,
  RoomDocument,
  SpectatorDocument,
} from "@/lib/rooms/types";
import { expireAtFromNow } from "@/lib/ttl";
import { DEFAULT_COUNTDOWN_MS } from "@/lib/typing/race-time";
import { pickRandomPassage } from "@/lib/typing/passages";
import { computeRaceResultRows } from "@/lib/rooms/race-results";
import {
  clampBotTargetAccuracy,
  clampBotTargetWpm,
} from "@/lib/typing/bot-config";
import {
  generateTypingBotUid,
  isTypingBotUid,
} from "@/lib/typing/bot-ids";

const MAX_CREATE_ATTEMPTS = 12;

export const MAX_TYPING_BOTS = 8;

/** Thrown when the room is racing or finished and the user is not already a member. */
export const ERR_ROOM_NOT_OPEN_FOR_JOIN =
  "This race already started. You can't join this room anymore." as const;

function normalizeRoomCode(code: string) {
  return code.trim().toUpperCase();
}

function roomRef(code: string) {
  return doc(db, "rooms", normalizeRoomCode(code));
}

/** Whether the room document still exists (e.g. to tell kick vs room deleted). */
export async function roomDocumentExists(code: string): Promise<boolean> {
  const snap = await getDoc(roomRef(code));
  return snap.exists();
}

function memberRef(code: string, uid: string) {
  return doc(db, "rooms", normalizeRoomCode(code), "members", uid);
}

function spectatorRef(code: string, uid: string) {
  return doc(db, "rooms", normalizeRoomCode(code), "spectators", uid);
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
        const expireAt = expireAtFromNow();
        tx.set(r, {
          code,
          hostId,
          status: "lobby",
          createdAt: serverTimestamp(),
          expireAt,
        });
        tx.set(hostMember, {
          label: hostLabel,
          joinedAt: serverTimestamp(),
          expireAt,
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

/** Join as lobby spectator (default for non-host). Host joins as member via createRoom. */
export async function joinLobbyAsSpectator(
  code: string,
  userId: string,
  label: string,
): Promise<void> {
  const r = await getDoc(roomRef(code));
  if (!r.exists()) {
    throw new Error("Room not found. Check the code or link.");
  }
  const roomData = r.data() as RoomDocument;
  if (roomData.status !== "lobby") {
    throw new Error(ERR_ROOM_NOT_OPEN_FOR_JOIN);
  }
  const expireAt = roomData.expireAt ?? expireAtFromNow();
  await setDoc(
    spectatorRef(code, userId),
    {
      label,
      joinedAt: serverTimestamp(),
      expireAt,
    },
    { merge: true },
  );
}

/** Join only if not already in the room as member or lobby spectator. */
export async function ensureInRoom(
  code: string,
  userId: string,
  label: string,
): Promise<void> {
  const r = await getDoc(roomRef(code));
  if (!r.exists()) {
    throw new Error("Room not found. Check the code or link.");
  }
  const data = r.data() as RoomDocument;
  const m = await getDoc(memberRef(code, userId));
  if (m.exists()) {
    return;
  }
  const s = await getDoc(spectatorRef(code, userId));
  if (s.exists()) {
    return;
  }
  if (data.status !== "lobby") {
    throw new Error(ERR_ROOM_NOT_OPEN_FOR_JOIN);
  }
  await joinLobbyAsSpectator(code, userId, label);
}

export type AddTypingBotOptions =
  | { preset: "random"; label?: string }
  | {
      preset: "custom";
      label?: string;
      targetWpm: number;
      targetAccuracy: number;
    };

/** Host adds a synthetic typing bot as a race participant (lobby only). */
export async function addTypingBot(
  code: string,
  hostId: string,
  options: AddTypingBotOptions = { preset: "random" },
): Promise<void> {
  const c = normalizeRoomCode(code);
  const rSnap = await getDoc(roomRef(c));
  if (!rSnap.exists()) {
    throw new Error("Room not found.");
  }
  const room = rSnap.data() as RoomDocument;
  if (room.hostId !== hostId) {
    throw new Error("Only the host can add bots.");
  }
  if (room.status !== "lobby") {
    throw new Error("You can only add bots before the race starts.");
  }
  const membersSnap = await getDocs(collection(db, "rooms", c, "members"));
  let botCount = 0;
  membersSnap.forEach((d) => {
    if (isTypingBotUid(d.id)) botCount += 1;
  });
  if (botCount >= MAX_TYPING_BOTS) {
    throw new Error(`You can add at most ${MAX_TYPING_BOTS} bots.`);
  }
  const trimmed = options.label?.trim();
  const defaultLabel = `Bot ${botCount + 1}`;
  const expireAt = room.expireAt ?? expireAtFromNow();
  const label =
    trimmed && trimmed.length > 0 ? trimmed.slice(0, 48) : defaultLabel;

  const base = {
    label,
    joinedAt: serverTimestamp(),
    expireAt,
  };

  if (options.preset === "custom") {
    const botTargetWpm = clampBotTargetWpm(options.targetWpm);
    const botTargetAccuracy = clampBotTargetAccuracy(options.targetAccuracy);
    await setDoc(memberRef(c, generateTypingBotUid()), {
      ...base,
      botTargetWpm,
      botTargetAccuracy,
    });
    return;
  }

  await setDoc(memberRef(c, generateTypingBotUid()), base);
}

/** Host moves a lobby spectator into the participant list. */
export async function admitSpectator(
  code: string,
  hostId: string,
  targetUid: string,
): Promise<void> {
  const c = normalizeRoomCode(code);
  const rSnap = await getDoc(roomRef(c));
  if (!rSnap.exists()) {
    throw new Error("Room not found.");
  }
  const room = rSnap.data() as RoomDocument;
  if (room.hostId !== hostId) {
    throw new Error("Only the host can admit players.");
  }
  if (room.status !== "lobby") {
    throw new Error("You can only admit players before the race starts.");
  }
  if (targetUid === hostId) {
    throw new Error("The host is already a participant.");
  }
  const specSnap = await getDoc(spectatorRef(c, targetUid));
  if (!specSnap.exists()) {
    throw new Error("That user is not a spectator.");
  }
  const memSnap = await getDoc(memberRef(c, targetUid));
  if (memSnap.exists()) {
    return;
  }
  const spec = specSnap.data() as SpectatorDocument;
  const expireAt = spec.expireAt ?? room.expireAt ?? expireAtFromNow();
  const batch = writeBatch(db);
  batch.delete(spectatorRef(c, targetUid));
  batch.set(memberRef(c, targetUid), {
    label: spec.label,
    joinedAt: serverTimestamp(),
    expireAt,
  });
  await batch.commit();
}

/** Host returns a participant to the spectator list (lobby only). */
export async function demoteToSpectator(
  code: string,
  hostId: string,
  targetUid: string,
): Promise<void> {
  const c = normalizeRoomCode(code);
  const rSnap = await getDoc(roomRef(c));
  if (!rSnap.exists()) {
    throw new Error("Room not found.");
  }
  const room = rSnap.data() as RoomDocument;
  if (room.hostId !== hostId) {
    throw new Error("Only the host can change player roles.");
  }
  if (room.status !== "lobby") {
    throw new Error("You can only change roles before the race starts.");
  }
  if (targetUid === hostId) {
    throw new Error("The host can't be moved to spectators.");
  }
  if (isTypingBotUid(targetUid)) {
    throw new Error("Bots can't be moved to spectators. Remove the bot instead.");
  }
  const memSnap = await getDoc(memberRef(c, targetUid));
  if (!memSnap.exists()) {
    throw new Error("That user is not a participant.");
  }
  const specSnap = await getDoc(spectatorRef(c, targetUid));
  if (specSnap.exists()) {
    return;
  }
  const mem = memSnap.data() as MemberDocument;
  const expireAt = mem.expireAt ?? room.expireAt ?? expireAtFromNow();
  const batch = writeBatch(db);
  batch.delete(memberRef(c, targetUid));
  batch.set(spectatorRef(c, targetUid), {
    label: mem.label,
    joinedAt: serverTimestamp(),
    expireAt,
  });
  await batch.commit();
}

/** Host removes a spectator from the room (lobby). */
export async function removeLobbySpectator(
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
    throw new Error("Only the host can remove spectators.");
  }
  if (targetUid === hostId) {
    throw new Error("The host is not listed as a spectator.");
  }
  await deleteDoc(spectatorRef(c, targetUid));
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
    const m = await getDoc(memberRef(c, userId));
    if (m.exists()) {
      await deleteDoc(memberRef(c, userId));
      return;
    }
    const s = await getDoc(spectatorRef(c, userId));
    if (s.exists()) {
      await deleteDoc(spectatorRef(c, userId));
    }
    return;
  }

  const membersSnap = await getDocs(collection(db, "rooms", c, "members"));
  const spectatorsSnap = await getDocs(collection(db, "rooms", c, "spectators"));
  const batch = writeBatch(db);
  membersSnap.forEach((d) => {
    batch.delete(d.ref);
  });
  spectatorsSnap.forEach((d) => {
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

export async function memberDocExists(
  code: string,
  uid: string,
): Promise<boolean> {
  const snap = await getDoc(memberRef(code, uid));
  return snap.exists();
}

export async function spectatorDocExists(
  code: string,
  uid: string,
): Promise<boolean> {
  const snap = await getDoc(spectatorRef(code, uid));
  return snap.exists();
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

export function subscribeToSpectators(
  code: string,
  onNext: (spectators: Record<string, SpectatorDocument>) => void,
  onError?: (e: Error) => void,
): Unsubscribe {
  const col = collection(db, "rooms", normalizeRoomCode(code), "spectators");
  return onSnapshot(
    col,
    (snap) => {
      const out: Record<string, SpectatorDocument> = {};
      snap.forEach((d) => {
        out[d.id] = d.data() as SpectatorDocument;
      });
      onNext(out);
    },
    (e) => onError?.(e as Error),
  );
}

/** Watch page: record presence while the match is live or finished (not for race participants). */
export async function upsertSpectatorPresence(
  code: string,
  userId: string,
  label: string,
): Promise<void> {
  const r = await getDoc(roomRef(code));
  if (!r.exists()) {
    return;
  }
  const data = r.data() as RoomDocument;
  if (data.status !== "racing" && data.status !== "done") {
    return;
  }
  const m = await getDoc(memberRef(code, userId));
  if (m.exists()) {
    return;
  }
  const expireAt = data.expireAt ?? expireAtFromNow();
  await setDoc(
    spectatorRef(code, userId),
    {
      label,
      joinedAt: serverTimestamp(),
      expireAt,
    },
    { merge: true },
  );
}

export async function removeSpectatorPresence(
  code: string,
  userId: string,
): Promise<void> {
  try {
    await deleteDoc(spectatorRef(code, userId));
  } catch {
    // Room may already be deleted by the host.
  }
}

export async function startRace(code: string, hostId: string): Promise<void> {
  const r = roomRef(code);
  const snap = await getDoc(r);
  if (!snap.exists()) {
    throw new Error("Room not found.");
  }
  const data = snap.data() as RoomDocument;
  if (data.hostId !== hostId) {
    throw new Error("Only the host can start the race.");
  }
  if (data.status !== "lobby") {
    throw new Error("A race already started or finished.");
  }
  const membersSnap = await getDocs(collection(db, "rooms", normalizeRoomCode(code), "members"));
  if (membersSnap.size < 2) {
    throw new Error("At least two people are required to start a race.");
  }
  await updateDoc(r, {
    status: "racing",
    passageText: pickRandomPassage(),
    countdownStartedAt: serverTimestamp(),
    countdownDurationMs: DEFAULT_COUNTDOWN_MS,
  });
}

export type MemberRacePatch = Partial<
  Pick<
    MemberDocument,
    | "typedIndex"
    | "errorCount"
    | "finishedAt"
    | "wpm"
    | "accuracy"
    | "performanceSamples"
  >
>;

export async function updateMemberRaceProgress(
  c: string,
  uid: string,
  patch: MemberRacePatch,
): Promise<void> {
  await updateDoc(memberRef(c, uid), patch);
}

/** Host-only: mark room done when every member has finished. */
export async function finalizeRaceIfComplete(
  c: string,
  hostId: string,
  members: Record<string, MemberDocument>,
): Promise<void> {
  const uids = Object.keys(members);
  if (uids.length === 0) {
    return;
  }
  const allFinished = uids.every((uid) => members[uid]?.finishedAt);
  if (!allFinished) {
    return;
  }
  const r = roomRef(c);
  const snap = await getDoc(r);
  if (!snap.exists()) {
    return;
  }
  const data = snap.data() as RoomDocument;
  if (data.hostId !== hostId || data.status !== "racing") {
    return;
  }
  const passageLen = data.passageText?.length ?? 0;
  const resultsSnapshot = computeRaceResultRows(passageLen, members);
  const performanceSeriesByUid: Record<string, PerformanceSample[]> = {};
  for (const uid of uids) {
    const series = members[uid]?.performanceSamples;
    if (series?.length) {
      performanceSeriesByUid[uid] = series;
    }
  }
  const hasSeries = Object.keys(performanceSeriesByUid).length > 0;
  await updateDoc(r, {
    status: "done",
    endedAt: serverTimestamp(),
    resultsSnapshot,
    ...(hasSeries ? { performanceSeriesByUid } : {}),
  });
}
