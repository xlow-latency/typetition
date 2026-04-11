"use client";

import { useMemo } from "react";
import type { SpectatorDocument } from "@/lib/rooms/types";

type Props = {
  spectators: Record<string, SpectatorDocument>;
  /** Highlight the signed-in user when they appear in the list (e.g. on watch). */
  currentUid?: string;
};

export function SpectatorListReadOnly({ spectators, currentUid }: Props) {
  const entries = useMemo(
    () =>
      Object.entries(spectators).sort(
        ([, a], [, b]) =>
          (a.joinedAt?.toMillis?.() ?? 0) - (b.joinedAt?.toMillis?.() ?? 0),
      ),
    [spectators],
  );

  if (entries.length === 0) {
    return null;
  }

  return (
    <div className="space-y-2">
      <p className="text-xs font-medium uppercase tracking-wide text-sky-700 dark:text-sky-400">
        Spectators ({entries.length})
      </p>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        Watching via the watch link — not racing in this room.
      </p>
      <ul className="space-y-2">
        {entries.map(([uid, s]) => (
          <li
            key={uid}
            className="rounded-lg border border-sky-100 bg-sky-50/80 px-3 py-2 text-sm text-sky-950 dark:border-sky-900/50 dark:bg-sky-950/30 dark:text-sky-100"
          >
            <span className="text-zinc-900 dark:text-zinc-100">{s.label}</span>
            {currentUid && uid === currentUid ? (
              <span className="ml-2 text-xs text-sky-600 dark:text-sky-400">
                (you)
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
