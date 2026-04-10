"use client";

import type { User } from "firebase/auth";
import { useState } from "react";
import { useAuth } from "@/components/providers/auth-provider";

function formatUserLabel(user: User) {
  if (user.displayName) return user.displayName;
  if (user.email) return user.email;
  if (user.isAnonymous) return "Guest";
  return user.uid.slice(0, 8) + "…";
}

export function HomeContent() {
  const { user, loading, signInWithGoogle, signInAnonymously, signOut } =
    useAuth();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
            Sign in to create or join rooms, race friends, and see live results.
            Rooms and live play come next—auth is step one.
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
          {loading ? (
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              Checking session…
            </p>
          ) : user ? (
            <div className="space-y-4">
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                Signed in as{" "}
                <span className="font-medium text-zinc-900 dark:text-zinc-100">
                  {formatUserLabel(user)}
                </span>
              </p>
              <button
                type="button"
                onClick={() => run(() => signOut())}
                disabled={busy}
                className="w-full rounded-full border border-zinc-300 bg-transparent px-4 py-2.5 text-sm font-medium text-zinc-900 transition hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:text-zinc-100 dark:hover:bg-zinc-900"
              >
                Sign out
              </button>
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
                onClick={() => run(() => signInAnonymously())}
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
