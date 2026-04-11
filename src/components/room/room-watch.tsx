"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { userLabel } from "@/lib/profile-label";
import {
  removeSpectatorPresence,
  subscribeToMembers,
  subscribeToRoom,
  subscribeToSpectators,
  upsertSpectatorPresence,
} from "@/lib/rooms/room-service";
import { obscuredRoomCode } from "@/lib/rooms/code";
import type {
  MemberDocument,
  RoomDocument,
  SpectatorDocument,
} from "@/lib/rooms/types";
import { SpectatorListReadOnly } from "@/components/room/spectator-list";
import {
  RoomCountdown,
  RoomResults,
  SpectatorPassage,
} from "@/components/room/room-game";
import {
  getRaceStartMs,
  isBeforeRaceStart,
  isRaceTypingPhase,
} from "@/lib/typing/race-time";

export function RoomWatch({ routeCode }: { routeCode: string }) {
  const code = useMemo(() => routeCode.trim().toUpperCase(), [routeCode]);
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [room, setRoom] = useState<RoomDocument | null | undefined>(undefined);
  const [members, setMembers] = useState<Record<string, MemberDocument>>({});
  const [spectatorsSnapshot, setSpectatorsSnapshot] = useState<
    Record<string, SpectatorDocument>
  >({});
  const [error, setError] = useState<string | null>(null);
  const [membersReady, setMembersReady] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const watchLink = useMemo(() => {
    if (typeof window === "undefined") return "";
    return `${window.location.origin}/room/${code}/watch`;
  }, [code]);

  const spectators = useMemo(() => {
    if (
      !room ||
      (room.status !== "racing" && room.status !== "done")
    ) {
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

  useEffect(() => {
    if (!code) return;
    const unsubRoom = subscribeToRoom(
      code,
      (r) => setRoom(r),
      (e) => setError(e.message),
    );
    const unsubMembers = subscribeToMembers(
      code,
      (m) => {
        setMembers(m);
        setMembersReady(true);
      },
      (e) => setError(e.message),
    );
    return () => {
      unsubRoom();
      unsubMembers();
    };
  }, [code]);

  useEffect(() => {
    if (!code || (roomStatus !== "racing" && roomStatus !== "done")) {
      return;
    }
    const unsub = subscribeToSpectators(
      code,
      (s) => setSpectatorsSnapshot(s),
      (e) => setError(e.message),
    );
    return () => {
      unsub();
    };
  }, [code, roomStatus]);

  useEffect(() => {
    if (roomStatus !== "racing") return;
    const id = window.setInterval(() => setNowMs(Date.now()), 100);
    return () => clearInterval(id);
  }, [roomStatus]);

  /** Send racers and lobby-phase viewers to the main room; keep pure spectators here. */
  useEffect(() => {
    if (!user || !room || !membersReady) return;
    if (room.status === "lobby") {
      router.replace(`/room/${code}`);
      return;
    }
    if (members[user.uid]) {
      router.replace(`/room/${code}`);
    }
  }, [user, room, members, membersReady, code, router]);

  const memberEntries = Object.entries(members).sort(
    ([, a], [, b]) =>
      (a.joinedAt?.toMillis?.() ?? 0) - (b.joinedAt?.toMillis?.() ?? 0),
  );

  const showSpectatorBody = Boolean(
    room &&
      user &&
      membersReady &&
      !members[user.uid] &&
      room.status !== "lobby",
  );

  useEffect(() => {
    if (!user || !showSpectatorBody || !code) return;
    void upsertSpectatorPresence(code, user.uid, userLabel(user));
    return () => {
      void removeSpectatorPresence(code, user.uid);
    };
  }, [user, showSpectatorBody, code]);

  const watchCodeVisible = Boolean(
    room &&
      (room.status === "done" || isRaceTypingPhase(room, nowMs)),
  );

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
        {room && user ? (
          <button
            type="button"
            onClick={() => void copyText(watchLink)}
            className="rounded-full border border-zinc-300 bg-transparent px-4 py-2 text-sm font-medium text-zinc-900 hover:bg-zinc-50 dark:border-zinc-600 dark:text-zinc-100 dark:hover:bg-zinc-900"
          >
            Copy watch link
          </button>
        ) : null}
      </div>

      <div className="space-y-1">
        <p className="text-xs font-medium uppercase tracking-wide text-sky-600 dark:text-sky-400">
          Spectator
        </p>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
          Watch live
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Follow the passage and live progress. You need the regular room link
          before the host starts to race.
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
          to watch this room.
        </p>
      ) : null}

      {room === undefined && user ? (
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Loading room…
        </p>
      ) : null}

      {room === null && user ? (
        <p className="text-sm text-red-600 dark:text-red-400" role="alert">
          This room does not exist or the host closed it.
        </p>
      ) : null}

      {error ? (
        <p className="text-sm text-red-600 dark:text-red-400" role="alert">
          {error}
        </p>
      ) : null}

      {showSpectatorBody && room ? (
        <div className="w-full min-w-0 space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              Room code
            </p>
            <p
              className="font-mono text-2xl font-semibold tracking-widest text-zinc-900 dark:text-zinc-50"
              aria-label={
                watchCodeVisible ? `Room code ${room.code}` : "Room code hidden until typing starts"
              }
            >
              {watchCodeVisible ? room.code : obscuredRoomCode(room.code)}
            </p>
          </div>

          {room.status === "racing" && getRaceStartMs(room) == null ? (
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              Preparing race…
            </p>
          ) : null}

          {room.status === "racing" && isBeforeRaceStart(room, nowMs) ? (
            <RoomCountdown room={room} nowMs={nowMs} />
          ) : null}

          {room.status === "racing" &&
          isRaceTypingPhase(room, nowMs) &&
          room.passageText ? (
            <SpectatorPassage room={room} />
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
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0 flex-1 text-zinc-900 dark:text-zinc-100">
                        {m.label}
                        {uid === room.hostId ? (
                          <span className="ml-2 text-xs text-zinc-500 dark:text-zinc-400">
                            (host)
                          </span>
                        ) : null}
                        {m.finishedAt ? (
                          <span className="ml-2 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                            Done
                            {typeof m.wpm === "number" ? ` · ${m.wpm} WPM` : ""}
                          </span>
                        ) : null}
                      </span>
                    </div>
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

          <SpectatorListReadOnly
            spectators={spectators}
            currentUid={user?.uid}
          />
        </div>
      ) : null}
    </div>
  );
}
