"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { userLabel } from "@/lib/profile-label";
import { parseJoinInput } from "@/lib/rooms/code";
import { createRoom } from "@/lib/rooms/room-service";

export function HomeContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, loading, signInWithGoogle, signInAsGuest, signOut } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [joinInput, setJoinInput] = useState("");
  const [guestNameOpen, setGuestNameOpen] = useState(false);
  const [guestName, setGuestName] = useState("");
  const [kickedFromRoom, setKickedFromRoom] = useState(false);

  const GUEST_NAME_MAX = 40;

  useEffect(() => {
    if (searchParams.get("kicked") !== "1") return;
    setKickedFromRoom(true);
    router.replace("/", { scroll: false });
  }, [searchParams, router]);

  async function run(action: () => Promise<void>) {
    setError(null);
    setBusy(true);
    try {
      await action();
    } catch (e) {
      const message = e instanceof Error ? e.message : "Something went wrong.";
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateRoom() {
    if (!user) return;
    setError(null);
    setBusy(true);
    try {
      const { code } = await createRoom(user.uid, userLabel(user));
      router.push(`/room/${code}`);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Could not create room.";
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  function handleJoinRoom() {
    const code = parseJoinInput(joinInput);
    if (!code) {
      setError("Enter a room code or paste a meeting link.");
      return;
    }
    setError(null);
    router.push(`/room/${code}`);
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 py-16">
      <div className="w-full max-w-lg space-y-8 text-center">
        <div className="space-y-3">
          <p className="text-sm font-medium uppercase tracking-widest text-zinc-500 dark:text-zinc-400">
            Typetition
          </p>
          <h1 className="text-balance text-3xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-4xl">
            Real-time typing competitions
          </h1>
          <p className="text-pretty text-base leading-relaxed text-zinc-600 dark:text-zinc-400">
            Sign in to create a room or join with a code or link. Invite others
            from the room lobby.
          </p>
        </div>

        {kickedFromRoom ? (
          <p
            className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-left text-sm text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
            role="status"
          >
            You were removed from the room by the host.
          </p>
        ) : null}

        <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
          {loading ? (
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              Checking session…
            </p>
          ) : user ? (
            <div className="space-y-5 text-left">
              <p className="text-center text-sm text-zinc-600 dark:text-zinc-400">
                Signed in as{" "}
                <span className="font-medium text-zinc-900 dark:text-zinc-100">
                  {userLabel(user)}
                </span>
              </p>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => void handleCreateRoom()}
                  disabled={busy}
                  className="w-full rounded-full bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
                >
                  Create room
                </button>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="join-input"
                  className="block text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400"
                >
                  Join with code or link
                </label>
                <input
                  id="join-input"
                  type="text"
                  value={joinInput}
                  onChange={(e) => setJoinInput(e.target.value)}
                  placeholder="e.g. ABCD2345 or paste the room link"
                  className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none ring-zinc-400 placeholder:text-zinc-400 focus:ring-2 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  autoComplete="off"
                />
                <button
                  type="button"
                  onClick={handleJoinRoom}
                  disabled={busy}
                  className="w-full rounded-full border border-zinc-300 bg-transparent px-4 py-2.5 text-sm font-medium text-zinc-900 transition hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:text-zinc-100 dark:hover:bg-zinc-900"
                >
                  Join room
                </button>
              </div>

              <button
                type="button"
                onClick={() => run(() => signOut())}
                disabled={busy}
                className="w-full rounded-full border border-zinc-300 bg-transparent px-4 py-2.5 text-sm font-medium text-zinc-900 transition hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:text-zinc-100 dark:hover:bg-zinc-900"
              >
                Sign out
              </button>
            </div>
          ) : guestNameOpen ? (
            <div className="space-y-4 text-left">
              <div className="space-y-2">
                <label
                  htmlFor="guest-display-name"
                  className="block text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400"
                >
                  Display name
                </label>
                <input
                  id="guest-display-name"
                  type="text"
                  value={guestName}
                  onChange={(e) =>
                    setGuestName(
                      e.target.value.slice(0, GUEST_NAME_MAX),
                    )
                  }
                  placeholder="How others see you in the room"
                  autoComplete="nickname"
                  className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none ring-zinc-400 placeholder:text-zinc-400 focus:ring-2 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  disabled={busy}
                />
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setGuestNameOpen(false);
                    setGuestName("");
                    setError(null);
                  }}
                  disabled={busy}
                  className="rounded-full border border-zinc-300 bg-transparent px-4 py-2.5 text-sm font-medium text-zinc-900 transition hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:text-zinc-100 dark:hover:bg-zinc-900"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={() =>
                    run(async () => {
                      const name = guestName.trim();
                      if (!name) {
                        throw new Error("Enter a display name.");
                      }
                      await signInAsGuest(name);
                      setGuestNameOpen(false);
                      setGuestName("");
                    })
                  }
                  disabled={busy}
                  className="rounded-full bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
                >
                  Continue
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
              <button
                type="button"
                onClick={() => run(() => signInWithGoogle())}
                disabled={busy}
                className="rounded-full bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
              >
                Continue with Google
              </button>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setGuestNameOpen(true);
                }}
                disabled={busy}
                className="rounded-full border border-zinc-300 bg-transparent px-4 py-2.5 text-sm font-medium text-zinc-900 transition hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:text-zinc-100 dark:hover:bg-zinc-900"
              >
                Continue as guest
              </button>
            </div>
          )}

          {error ? (
            <p
              className="mt-4 text-left text-sm text-red-600 dark:text-red-400"
              role="alert"
            >
              {error}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
