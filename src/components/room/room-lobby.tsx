"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { userLabel } from "@/lib/profile-label";
import {
  ensureInRoom,
  kickMember,
  leaveRoom,
  subscribeToMembers,
  subscribeToOwnMembership,
  subscribeToRoom,
} from "@/lib/rooms/room-service";
import type { MemberDocument, RoomDocument } from "@/lib/rooms/types";

export function RoomLobby({ routeCode }: { routeCode: string }) {
  const router = useRouter();
  const code = useMemo(() => routeCode.trim().toUpperCase(), [routeCode]);
  const { user, loading: authLoading } = useAuth();
  const [room, setRoom] = useState<RoomDocument | null | undefined>(
    undefined,
  );
  const [members, setMembers] = useState<Record<string, MemberDocument>>({});
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [kickingUid, setKickingUid] = useState<string | null>(null);
  const hadMemberDoc = useRef(false);

  const roomLink = useMemo(() => {
    if (typeof window === "undefined") return "";
    return `${window.location.origin}/room/${code}`;
  }, [code]);

  const copyText = useCallback(async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      setError("Could not copy to clipboard.");
    }
  }, []);

  const handleLeaveRoom = useCallback(async () => {
    if (!user) return;
    setLeaving(true);
    setError(null);
    try {
      await leaveRoom(code, user.uid);
      router.push("/");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not leave the room.");
    } finally {
      setLeaving(false);
    }
  }, [user, code, router]);

  const handleKick = useCallback(
    async (targetUid: string) => {
      if (!user || !room) return;
      setError(null);
      setKickingUid(targetUid);
      try {
        await kickMember(code, user.uid, targetUid);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not remove player.");
      } finally {
        setKickingUid(null);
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

  /** If our member doc is removed (kicked or room ended), leave the lobby UI. */
  useEffect(() => {
    if (!user || !code) return;
    hadMemberDoc.current = false;
    const unsub = subscribeToOwnMembership(
      code,
      user.uid,
      (exists) => {
        if (exists) {
          hadMemberDoc.current = true;
          return;
        }
        if (hadMemberDoc.current) {
          router.replace("/");
        }
      },
      (e) => setError(e.message),
    );
    return () => {
      unsub();
    };
  }, [user, code, router]);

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
  }, [authLoading, user, code]);

  const memberEntries = Object.entries(members).sort(
    ([, a], [, b]) =>
      (a.joinedAt?.toMillis?.() ?? 0) - (b.joinedAt?.toMillis?.() ?? 0),
  );

  const isHost = Boolean(
    user && room && user.uid === room.hostId,
  );

  if (!code) {
    return (
      <p className="text-sm text-red-600 dark:text-red-400">Invalid room.</p>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-6 px-6 py-12">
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
          Room lobby
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Share the link or code so others can join. Live racing comes in a
          later step.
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
          This room does not exist or was removed.
        </p>
      ) : null}

      {error ? (
        <p className="text-sm text-red-600 dark:text-red-400" role="alert">
          {error}
        </p>
      ) : null}

      {room && user ? (
        <div className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              Room code
            </p>
            <p className="font-mono text-2xl font-semibold tracking-widest text-zinc-900 dark:text-zinc-50">
              {room.code}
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

          <div>
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              People ({memberEntries.length})
            </p>
            <ul className="space-y-2">
              {memberEntries.map(([uid, m]) => (
                <li
                  key={uid}
                  className="flex items-center justify-between gap-2 rounded-lg border border-zinc-100 px-3 py-2 text-sm dark:border-zinc-800"
                >
                  <span className="min-w-0 flex-1 text-zinc-900 dark:text-zinc-100">
                    {m.label}
                    {uid === room.hostId ? (
                      <span className="ml-2 text-xs text-zinc-500 dark:text-zinc-400">
                        (host)
                      </span>
                    ) : null}
                  </span>
                  {isHost && uid !== room.hostId ? (
                    <button
                      type="button"
                      onClick={() => void handleKick(uid)}
                      disabled={Boolean(kickingUid) || joining || leaving}
                      className="shrink-0 rounded-full border border-zinc-300 px-3 py-1 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    >
                      {kickingUid === uid ? "…" : "Kick"}
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
    </div>
  );
}
