"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { userLabel } from "@/lib/profile-label";
import {
  addTypingBot,
  admitSpectator,
  demoteToSpectator,
  ensureInRoom,
  ERR_ROOM_NOT_OPEN_FOR_JOIN,
  finalizeRaceIfComplete,
  kickMember,
  leaveRoom,
  MAX_TYPING_BOTS,
  memberDocExists,
  removeLobbySpectator,
  roomDocumentExists,
  spectatorDocExists,
  startRace,
  subscribeToMembers,
  subscribeToSpectators,
  subscribeToOwnMembership,
  subscribeToRoom,
} from "@/lib/rooms/room-service";
import { HostBotRaceDriver } from "@/components/room/host-bot-race";
import {
  BOT_TARGET_ACCURACY_MAX,
  BOT_TARGET_ACCURACY_MIN,
  BOT_TARGET_WPM_MAX,
  BOT_TARGET_WPM_MIN,
  formatBotPresetSummary,
} from "@/lib/typing/bot-config";
import { isTypingBotUid } from "@/lib/typing/bot-ids";
import { subscribeToOwnSpectator } from "@/lib/rooms/subscribe-user-spectator";
import type {
  MemberDocument,
  RoomDocument,
  SpectatorDocument,
} from "@/lib/rooms/types";
import { SpectatorListReadOnly } from "@/components/room/spectator-list";
import {
  RoomCountdown,
  RoomResults,
  RoomTypingRace,
} from "@/components/room/room-game";
import {
  getRaceStartMs,
  isBeforeRaceStart,
  isRaceTypingPhase,
} from "@/lib/typing/race-time";

export function RoomLobby({ routeCode }: { routeCode: string }) {
  const router = useRouter();
  const code = useMemo(() => routeCode.trim().toUpperCase(), [routeCode]);
  const { user, loading: authLoading } = useAuth();
  const [room, setRoom] = useState<RoomDocument | null | undefined>(
    undefined,
  );
  const [members, setMembers] = useState<Record<string, MemberDocument>>({});
  const [spectatorsSnapshot, setSpectatorsSnapshot] = useState<
    Record<string, SpectatorDocument>
  >({});
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [hostActionUid, setHostActionUid] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [addingBot, setAddingBot] = useState(false);
  const [customBotWpm, setCustomBotWpm] = useState("70");
  const [customBotAccuracy, setCustomBotAccuracy] = useState("95");
  const [customBotLabel, setCustomBotLabel] = useState("");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const hadMemberEver = useRef(false);
  const hadSpectEver = useRef(false);
  const intentionalLeaveRef = useRef(false);

  const roomLink = useMemo(() => {
    if (typeof window === "undefined") return "";
    return `${window.location.origin}/room/${code}`;
  }, [code]);

  const spectators = useMemo(() => {
    if (!room || room.status === "lobby") {
      return {};
    }
    return spectatorsSnapshot;
  }, [room, spectatorsSnapshot]);

  const roomStatus = room?.status;

  const copyText = useCallback(async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      setError("Could not copy to clipboard.");
    }
  }, []);

  /** Stable identity so child race effects (performance sample interval) are not reset every Firestore tick. */
  const reportRaceError = useCallback((msg: string) => {
    setError(msg);
  }, []);

  const handleLeaveRoom = useCallback(async () => {
    if (!user) return;
    setLeaving(true);
    setError(null);
    intentionalLeaveRef.current = true;
    try {
      await leaveRoom(code, user.uid);
      router.push("/");
    } catch (e) {
      intentionalLeaveRef.current = false;
      setError(e instanceof Error ? e.message : "Could not leave the room.");
    } finally {
      setLeaving(false);
    }
  }, [user, code, router]);

  const handleStartRace = useCallback(async () => {
    if (!user || !room) return;
    if (Object.keys(members).length < 2) {
      setError("At least two people are required to start a race.");
      return;
    }
    setStarting(true);
    setError(null);
    try {
      await startRace(code, user.uid);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start the race.");
    } finally {
      setStarting(false);
    }
  }, [user, room, code, members]);

  const handleKickParticipant = useCallback(
    async (targetUid: string) => {
      if (!user || !room) return;
      setError(null);
      setHostActionUid(targetUid);
      try {
        await kickMember(code, user.uid, targetUid);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not remove player.");
      } finally {
        setHostActionUid(null);
      }
    },
    [user, room, code],
  );

  const handleDemote = useCallback(
    async (targetUid: string) => {
      if (!user || !room) return;
      setError(null);
      setHostActionUid(targetUid);
      try {
        await demoteToSpectator(code, user.uid, targetUid);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not move to spectators.");
      } finally {
        setHostActionUid(null);
      }
    },
    [user, room, code],
  );

  const handleAdmit = useCallback(
    async (targetUid: string) => {
      if (!user || !room) return;
      setError(null);
      setHostActionUid(targetUid);
      try {
        await admitSpectator(code, user.uid, targetUid);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not admit player.");
      } finally {
        setHostActionUid(null);
      }
    },
    [user, room, code],
  );

  const handleAddRandomBot = useCallback(async () => {
    if (!user || !room) return;
    setAddingBot(true);
    setError(null);
    try {
      await addTypingBot(code, user.uid, { preset: "random" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add bot.");
    } finally {
      setAddingBot(false);
    }
  }, [user, room, code]);

  const handleAddCustomBot = useCallback(async () => {
    if (!user || !room) return;
    const wpm = Number.parseInt(customBotWpm, 10);
    const acc = Number.parseInt(customBotAccuracy, 10);
    if (
      !Number.isFinite(wpm) ||
      !Number.isFinite(acc) ||
      Number.isNaN(wpm) ||
      Number.isNaN(acc)
    ) {
      setError("Enter whole numbers for WPM and accuracy.");
      return;
    }
    if (
      wpm < BOT_TARGET_WPM_MIN ||
      wpm > BOT_TARGET_WPM_MAX ||
      acc < BOT_TARGET_ACCURACY_MIN ||
      acc > BOT_TARGET_ACCURACY_MAX
    ) {
      setError(
        `WPM must be ${BOT_TARGET_WPM_MIN}–${BOT_TARGET_WPM_MAX}, accuracy ${BOT_TARGET_ACCURACY_MIN}–${BOT_TARGET_ACCURACY_MAX}.`,
      );
      return;
    }
    setAddingBot(true);
    setError(null);
    try {
      await addTypingBot(code, user.uid, {
        preset: "custom",
        targetWpm: wpm,
        targetAccuracy: acc,
        label: customBotLabel.trim() || undefined,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add bot.");
    } finally {
      setAddingBot(false);
    }
  }, [
    user,
    room,
    code,
    customBotWpm,
    customBotAccuracy,
    customBotLabel,
  ]);

  const handleRemoveSpectator = useCallback(
    async (targetUid: string) => {
      if (!user || !room) return;
      setError(null);
      setHostActionUid(targetUid);
      try {
        await removeLobbySpectator(code, user.uid, targetUid);
      } catch (e) {
        setError(
          e instanceof Error ? e.message : "Could not remove spectator.",
        );
      } finally {
        setHostActionUid(null);
      }
    },
    [user, room, code],
  );

  useEffect(() => {
    if (!code) return;
    const unsubRoom = subscribeToRoom(
      code,
      (r) => setRoom(r),
      (e) => setError(e.message),
    );
    const unsubMembers = subscribeToMembers(
      code,
      (m) => setMembers(m),
      (e) => setError(e.message),
    );
    return () => {
      unsubRoom();
      unsubMembers();
    };
  }, [code]);

  useEffect(() => {
    if (!code) return;
    const unsub = subscribeToSpectators(
      code,
      (s) => setSpectatorsSnapshot(s),
      (e) => setError(e.message),
    );
    return () => {
      unsub();
    };
  }, [code]);

  /**
   * If our member or spectator doc is removed, leave the room UI - unless we
   * left on purpose, were admitted (spectator→member), or demoted (member→spectator).
   */
  useEffect(() => {
    if (!user || !code) return;
    hadMemberEver.current = false;
    hadSpectEver.current = false;
    const unsubM = subscribeToOwnMembership(
      code,
      user.uid,
      (exists) => {
        if (exists) {
          hadMemberEver.current = true;
          return;
        }
        if (!hadMemberEver.current) return;
        if (intentionalLeaveRef.current) {
          intentionalLeaveRef.current = false;
          router.replace("/");
          return;
        }
        void (async () => {
          if (await spectatorDocExists(code, user.uid)) {
            return;
          }
          const roomStillThere = await roomDocumentExists(code);
          router.replace(roomStillThere ? "/?kicked=1" : "/");
        })();
      },
      (e) => setError(e.message),
    );
    const unsubS = subscribeToOwnSpectator(
      code,
      user.uid,
      (exists) => {
        if (exists) {
          hadSpectEver.current = true;
          return;
        }
        if (!hadSpectEver.current) return;
        if (intentionalLeaveRef.current) {
          intentionalLeaveRef.current = false;
          router.replace("/");
          return;
        }
        void (async () => {
          if (await memberDocExists(code, user.uid)) {
            return;
          }
          const roomStillThere = await roomDocumentExists(code);
          router.replace(roomStillThere ? "/?kicked=1" : "/");
        })();
      },
      (e) => setError(e.message),
    );
    return () => {
      unsubM();
      unsubS();
    };
  }, [user, code, router]);

  /** Non-participants follow the race on the watch page once it starts. */
  useEffect(() => {
    if (!user || !room) return;
    if (room.status === "lobby") return;
    if (members[user.uid]) return;
    if (spectatorsSnapshot[user.uid]) {
      router.replace(`/room/${code}/watch`);
    }
  }, [user, room, members, spectatorsSnapshot, code, router]);

  useEffect(() => {
    if (authLoading || !user || !code) return;
    let cancelled = false;
    void (async () => {
      setJoining(true);
      setError(null);
      try {
        await ensureInRoom(code, user.uid, userLabel(user));
        if (!cancelled) setJoining(false);
      } catch (e) {
        if (
          e instanceof Error &&
          e.message === ERR_ROOM_NOT_OPEN_FOR_JOIN
        ) {
          if (!cancelled) {
            setJoining(false);
            router.replace(`/room/${code}/watch`);
          }
          return;
        }
        const message =
          e instanceof Error ? e.message : "Could not join this room.";
        if (!cancelled) {
          setError(message);
          setJoining(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authLoading, user, code, router]);

  const memberEntries = Object.entries(members).sort(
    ([, a], [, b]) =>
      (a.joinedAt?.toMillis?.() ?? 0) - (b.joinedAt?.toMillis?.() ?? 0),
  );

  const spectatorLobbyEntries = Object.entries(spectatorsSnapshot).sort(
    ([, a], [, b]) =>
      (a.joinedAt?.toMillis?.() ?? 0) - (b.joinedAt?.toMillis?.() ?? 0),
  );

  const isHost = Boolean(
    user && room && user.uid === room.hostId,
  );

  const isParticipant = Boolean(user && members[user.uid]);
  const isLobbySpectator = Boolean(
    room?.status === "lobby" && user && spectatorsSnapshot[user.uid],
  );
  const isInRoom = Boolean(
    user &&
      room &&
      (members[user.uid] ||
        (room.status === "lobby" && spectatorsSnapshot[user.uid])),
  );

  /** Smooth countdown / phase transitions while a race is in progress. */
  useEffect(() => {
    if (roomStatus !== "racing") return;
    const id = window.setInterval(() => setNowMs(Date.now()), 100);
    return () => clearInterval(id);
  }, [roomStatus]);

  /** Host closes the room when everyone has a finish time. */
  useEffect(() => {
    if (!user || !room || user.uid !== room.hostId) return;
    if (room.status !== "racing") return;
    void finalizeRaceIfComplete(code, user.uid, members);
  }, [user, room, code, members]);

  if (!code) {
    return (
      <p className="text-sm text-red-600 dark:text-red-400">Invalid room.</p>
    );
  }

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-2xl flex-col gap-6 px-6 py-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/"
          className="text-sm font-medium text-zinc-600 underline-offset-4 hover:underline dark:text-zinc-400"
        >
          ← Home
        </Link>
        {user && room ? (
          <button
            type="button"
            onClick={() => void handleLeaveRoom()}
            disabled={leaving || joining}
            className="rounded-full border border-red-200 bg-transparent px-4 py-2 text-sm font-medium text-red-700 transition hover:bg-red-50 disabled:opacity-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40"
          >
            {leaving ? "Leaving…" : "Leave room"}
          </button>
        ) : null}
      </div>

      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
          Typing room
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {isHost
            ? "Share the link or code so people can join as spectators; admit them when they should race. You can add typing bots so races can start without a second human. Start when at least two participants are ready."
            : "You join as a spectator until the host admits you. The code matches the room in your URL if you need it."}
        </p>
      </div>

      {authLoading ? (
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Checking session…
        </p>
      ) : !user ? (
        <p className="text-sm text-zinc-700 dark:text-zinc-300">
          <Link href="/" className="font-medium underline underline-offset-4">
            Sign in
          </Link>{" "}
          to enter this room.
        </p>
      ) : null}

      {joining && user ? (
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Joining room…
        </p>
      ) : null}

      {room === undefined && user && !joining ? (
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Loading room…
        </p>
      ) : null}

      {room === null && !joining && user ? (
        <p className="text-sm text-red-600 dark:text-red-400" role="alert">
          This room does not exist or the host closed it.
        </p>
      ) : null}

      {error ? (
        <p className="text-sm text-red-600 dark:text-red-400" role="alert">
          {error}
        </p>
      ) : null}

      {room && user && isInRoom ? (
        <div className="w-full min-w-0 space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              Room code
            </p>
            <p
              className="font-mono text-2xl font-semibold tracking-widest text-zinc-900 dark:text-zinc-50"
              aria-label={`Room code ${room.code}`}
            >
              {room.code}
            </p>
          </div>

          {isHost ? (
            <div className="space-y-3 rounded-xl border border-dashed border-zinc-300 bg-zinc-50/80 p-4 dark:border-zinc-600 dark:bg-zinc-900/40">
              <div>
                <p className="text-sm font-medium text-zinc-900 dark:text-zinc-50">
                  Invite &amp; admit
                </p>
                <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                  Only you can copy the room link - others join as spectators until
                  you admit them to race.
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={() => void copyText(roomLink)}
                  className="rounded-full bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
                >
                  Copy meeting link
                </button>
                <button
                  type="button"
                  onClick={() => void copyText(room.code)}
                  className="rounded-full border border-zinc-300 bg-transparent px-4 py-2.5 text-sm font-medium text-zinc-900 hover:bg-zinc-50 dark:border-zinc-600 dark:text-zinc-100 dark:hover:bg-zinc-900"
                >
                  Copy code
                </button>
              </div>
            </div>
          ) : null}

          {room.status === "lobby" && isHost ? (
            <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-950">
              <p className="text-sm font-medium text-zinc-900 dark:text-zinc-50">
                Typing bots
              </p>
              <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                Bots join the racer list immediately and type when the race starts.
                Add a random bot (varied speed and ~2% mistakes) or set WPM and
                target accuracy yourself. Remove bots like any other player before
                the race.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => void handleAddRandomBot()}
                  disabled={
                    addingBot ||
                    joining ||
                    leaving ||
                    Object.keys(members).filter((id) => isTypingBotUid(id))
                      .length >= MAX_TYPING_BOTS
                  }
                  className="rounded-full border border-zinc-300 bg-transparent px-4 py-2 text-sm font-medium text-zinc-900 transition hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:text-zinc-100 dark:hover:bg-zinc-900"
                >
                  {addingBot ? "Adding…" : "Add random bot"}
                </button>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {
                    Object.keys(members).filter((id) => isTypingBotUid(id)).length
                  }
                  /{MAX_TYPING_BOTS} bots
                </p>
              </div>
              <div className="mt-4 space-y-3 border-t border-zinc-100 pt-4 dark:border-zinc-800">
                <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Custom bot
                </p>
                <div className="grid gap-3 sm:grid-cols-[auto_auto_1fr_auto] sm:items-end">
                  <label className="flex min-w-0 flex-col gap-1 text-xs text-zinc-600 dark:text-zinc-400">
                    WPM
                    <input
                      type="number"
                      inputMode="numeric"
                      min={BOT_TARGET_WPM_MIN}
                      max={BOT_TARGET_WPM_MAX}
                      value={customBotWpm}
                      onChange={(e) => setCustomBotWpm(e.target.value)}
                      className="w-full min-w-[5rem] rounded-lg border border-zinc-200 bg-white px-2 py-1.5 font-mono text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                    />
                  </label>
                  <label className="flex min-w-0 flex-col gap-1 text-xs text-zinc-600 dark:text-zinc-400">
                    Target accuracy %
                    <input
                      type="number"
                      inputMode="numeric"
                      min={BOT_TARGET_ACCURACY_MIN}
                      max={BOT_TARGET_ACCURACY_MAX}
                      value={customBotAccuracy}
                      onChange={(e) => setCustomBotAccuracy(e.target.value)}
                      className="w-full min-w-[5rem] rounded-lg border border-zinc-200 bg-white px-2 py-1.5 font-mono text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                    />
                  </label>
                  <label className="flex min-w-0 flex-col gap-1 text-xs text-zinc-600 dark:text-zinc-400 sm:col-span-1">
                    Display name (optional)
                    <input
                      type="text"
                      maxLength={48}
                      value={customBotLabel}
                      onChange={(e) => setCustomBotLabel(e.target.value)}
                      placeholder="e.g. Coach"
                      className="w-full rounded-lg border border-zinc-200 bg-white px-2 py-1.5 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleAddCustomBot()}
                    disabled={
                      addingBot ||
                      joining ||
                      leaving ||
                      Object.keys(members).filter((id) => isTypingBotUid(id))
                        .length >= MAX_TYPING_BOTS
                    }
                    className="rounded-full bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
                  >
                    {addingBot ? "Adding…" : "Add custom bot"}
                  </button>
                </div>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-500">
                  WPM {BOT_TARGET_WPM_MIN}–{BOT_TARGET_WPM_MAX}; accuracy{" "}
                  {BOT_TARGET_ACCURACY_MIN}–{BOT_TARGET_ACCURACY_MAX}% (higher means
                  fewer simulated mistakes).
                </p>
              </div>
            </div>
          ) : null}

          {room.status === "racing" && getRaceStartMs(room) == null ? (
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              Preparing race…
            </p>
          ) : null}

          {room.status === "lobby" && isHost ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => void handleStartRace()}
                  disabled={
                    starting ||
                    joining ||
                    leaving ||
                    memberEntries.length < 2
                  }
                  className="rounded-full bg-emerald-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-emerald-500 disabled:opacity-50"
                >
                  {starting ? "Starting…" : "Start race"}
                </button>
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  Everyone in the room will get the same short passage.
                </p>
              </div>
              {memberEntries.length < 2 ? (
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  Waiting for at least one more admitted participant - you need
                  two people in the racer list to start.
                </p>
              ) : null}
            </div>
          ) : null}

          {room.status === "lobby" && !isHost && isLobbySpectator ? (
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              You&apos;re in the room as a spectator. Wait for the host to admit you
              to race, or watch the race.
            </p>
          ) : null}
          {room.status === "lobby" && !isHost && isParticipant && !isLobbySpectator ? (
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Waiting for the host to start the race…
            </p>
          ) : null}

          {room.status === "racing" && isBeforeRaceStart(room, nowMs) ? (
            <RoomCountdown room={room} nowMs={nowMs} />
          ) : null}

          {room.status === "racing" &&
          isRaceTypingPhase(room, nowMs) &&
          room.passageText &&
          isHost &&
          Object.keys(members).some((id) => isTypingBotUid(id)) ? (
            <HostBotRaceDriver
              code={code}
              room={room}
              members={members}
              hostUserId={user.uid}
              onError={reportRaceError}
            />
          ) : null}

          {room.status === "racing" &&
          isRaceTypingPhase(room, nowMs) &&
          room.passageText ? (
            <RoomTypingRace
              key={`${code}-${String(getRaceStartMs(room))}`}
              code={code}
              room={room}
              userId={user.uid}
              members={members}
              onError={reportRaceError}
              nowMs={nowMs}
            />
          ) : null}

          {room.status === "done" ? (
            <RoomResults room={room} members={members} />
          ) : null}

          <div>
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              Racers ({memberEntries.length})
            </p>
            <ul className="space-y-2">
              {memberEntries.map(([uid, m]) => {
                const passageLen = room.passageText?.length ?? 0;
                const pct =
                  passageLen > 0
                    ? Math.min(
                        100,
                        Math.round(((m.typedIndex ?? 0) / passageLen) * 100),
                      )
                    : 0;
                const showProgress =
                  (room.status === "racing" || room.status === "done") &&
                  passageLen > 0;
                return (
                  <li
                    key={uid}
                    className="rounded-lg border border-zinc-100 px-3 py-2 text-sm dark:border-zinc-800"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="min-w-0 flex-1 text-zinc-900 dark:text-zinc-100">
                        {m.label}
                        {uid === room.hostId ? (
                          <span className="ml-2 text-xs text-zinc-500 dark:text-zinc-400">
                            (host)
                          </span>
                        ) : null}
                        {isTypingBotUid(uid) ? (
                          <span className="ml-2 text-xs text-zinc-500 dark:text-zinc-400">
                            (bot)
                          </span>
                        ) : null}
                        {m.finishedAt ? (
                          <span className="ml-2 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                            Done
                            {typeof m.wpm === "number" ? ` · ${m.wpm} WPM` : ""}
                          </span>
                        ) : null}
                      </span>
                      {isHost && uid !== room.hostId ? (
                        <div className="flex shrink-0 flex-wrap justify-end gap-1">
                          {room.status === "lobby" && !isTypingBotUid(uid) ? (
                            <button
                              type="button"
                              onClick={() => void handleDemote(uid)}
                              disabled={
                                Boolean(hostActionUid) || joining || leaving
                              }
                              className="rounded-full border border-zinc-300 px-3 py-1 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-zinc-800"
                            >
                              {hostActionUid === uid ? "…" : "To spectator"}
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => void handleKickParticipant(uid)}
                            disabled={Boolean(hostActionUid) || joining || leaving}
                            className="rounded-full border border-zinc-300 px-3 py-1 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-zinc-800"
                          >
                            {hostActionUid === uid ? "…" : "Kick"}
                          </button>
                        </div>
                      ) : null}
                    </div>
                    {isTypingBotUid(uid) ? (
                      <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                        {formatBotPresetSummary(m)}
                      </p>
                    ) : null}
                    {showProgress ? (
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                        <div
                          className="h-full rounded-full bg-emerald-500 transition-[width] duration-200"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </div>

          {room.status === "lobby" ? (
            <div>
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                Spectators ({spectatorLobbyEntries.length})
              </p>
              {spectatorLobbyEntries.length === 0 ? (
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  No one is waiting as a spectator.
                </p>
              ) : (
                <ul className="space-y-2">
                  {spectatorLobbyEntries.map(([uid, s]) => (
                    <li
                      key={uid}
                      className="rounded-lg border border-zinc-100 px-3 py-2 text-sm dark:border-zinc-800"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="min-w-0 flex-1 text-zinc-900 dark:text-zinc-100">
                          {s.label}
                        </span>
                        {isHost ? (
                          <div className="flex shrink-0 flex-wrap justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => void handleAdmit(uid)}
                              disabled={
                                Boolean(hostActionUid) || joining || leaving
                              }
                              className="rounded-full bg-zinc-900 px-3 py-1 text-xs font-medium text-white transition hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
                            >
                              {hostActionUid === uid ? "…" : "Admit"}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleRemoveSpectator(uid)}
                              disabled={
                                Boolean(hostActionUid) || joining || leaving
                              }
                              className="rounded-full border border-zinc-300 px-3 py-1 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-zinc-800"
                            >
                              {hostActionUid === uid ? "…" : "Remove"}
                            </button>
                          </div>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}

          {room.status === "racing" || room.status === "done" ? (
            <SpectatorListReadOnly spectators={spectators} />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
