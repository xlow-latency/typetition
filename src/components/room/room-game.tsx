"use client";

import { Timestamp } from "firebase/firestore";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RacePerformanceChart } from "@/components/room/race-performance-chart";
import type {
  MemberDocument,
  PerformanceSample,
  RaceResultRow,
  RoomDocument,
} from "@/lib/rooms/types";
import { computeRaceResultRows } from "@/lib/rooms/race-results";
import {
  appendPerformanceSample,
  buildPerformanceSample,
  getPerformanceSeriesMap,
} from "@/lib/typing/performance-samples";
import { computeAccuracy, computeWpm } from "@/lib/typing/metrics";
import { getRaceStartMs, isRaceTypingPhase } from "@/lib/typing/race-time";
import {
  updateMemberRaceProgress,
  type MemberRacePatch,
} from "@/lib/rooms/room-service";
import { isTypingBotUid } from "@/lib/typing/bot-ids";

const PROGRESS_FLUSH_MS = 200;
const PERFORMANCE_SAMPLE_MS = 500;

type RoomGameProps = {
  code: string;
  room: RoomDocument;
  userId: string;
  members: Record<string, MemberDocument>;
  onError: (message: string) => void;
};

export function RoomCountdown({ room, nowMs }: { room: RoomDocument; nowMs: number }) {
  const start = getRaceStartMs(room);
  if (start == null) {
    return (
      <div
        className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-zinc-200 bg-zinc-900 px-8 py-12 text-center dark:border-zinc-700"
        role="status"
        aria-live="polite"
      >
        <p className="text-sm text-zinc-400">Preparing countdown…</p>
      </div>
    );
  }
  const leftSec = Math.max(0, Math.ceil((start - nowMs) / 1000));
  return (
    <div
      className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-zinc-200 bg-zinc-900 px-8 py-12 text-center dark:border-zinc-700"
      role="status"
      aria-live="polite"
    >
      <p className="text-sm font-medium text-zinc-300">Get ready</p>
      <p className="text-6xl font-semibold tabular-nums text-white">{leftSec}</p>
      <p className="max-w-sm text-sm text-zinc-400">
        The passage appears when the timer hits zero.
      </p>
    </div>
  );
}

/** Read-only passage for spectators (same wrap behavior as the typing surface). */
export function SpectatorPassage({ room }: { room: RoomDocument }) {
  const passage = room.passageText ?? "";
  return (
    <div className="w-full min-w-0 max-w-full space-y-2">
      <p className="text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
        Passage
      </p>
      <div
        className="min-h-[5rem] w-full max-w-full min-w-0 break-words rounded-xl border border-zinc-200 bg-white p-4 text-lg leading-relaxed tracking-wide text-zinc-800 shadow-inner [overflow-wrap:anywhere] dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
        aria-label="Passage (read-only)"
      >
        {passage.split("").map((ch, i) => (
          <span key={i}>{ch}</span>
        ))}
      </div>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        Live progress below - you&apos;re not in this race.
      </p>
    </div>
  );
}

export function RoomTypingRace({
  code,
  room,
  userId,
  members,
  onError,
  nowMs,
}: RoomGameProps & { nowMs: number }) {
  const passage = room.passageText ?? "";
  const raceStartMs = getRaceStartMs(room);
  const mine = members[userId];
  const finished = Boolean(mine?.finishedAt);

  const typingPhase = isRaceTypingPhase(room, nowMs);

  const [localIndex, setLocalIndex] = useState(() => mine?.typedIndex ?? 0);
  const [localErrors, setLocalErrors] = useState(() => mine?.errorCount ?? 0);
  const flushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingPatch = useRef<MemberRacePatch | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const localErrorsRef = useRef(0);
  const localIndexRef = useRef(0);
  const performanceSamplesRef = useRef<PerformanceSample[]>([]);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    localErrorsRef.current = localErrors;
  }, [localErrors]);

  useEffect(() => {
    localIndexRef.current = localIndex;
  }, [localIndex]);

  useEffect(() => {
    if (!typingPhase || finished) return;
    inputRef.current?.focus();
  }, [typingPhase, finished, passage]);

  const flushProgress = useCallback(() => {
    const patch = pendingPatch.current;
    pendingPatch.current = null;
    if (!patch) return;
    void updateMemberRaceProgress(code, userId, patch).catch((e) => {
      onErrorRef.current(
        e instanceof Error ? e.message : "Could not sync progress.",
      );
    });
  }, [code, userId]);

  const scheduleFlush = useCallback(
    (patch: MemberRacePatch) => {
      pendingPatch.current = { ...pendingPatch.current, ...patch };
      if (flushTimer.current) {
        clearTimeout(flushTimer.current);
      }
      flushTimer.current = setTimeout(() => {
        flushTimer.current = null;
        flushProgress();
      }, PROGRESS_FLUSH_MS);
    },
    [flushProgress],
  );

  useEffect(() => {
    return () => {
      if (flushTimer.current) clearTimeout(flushTimer.current);
      flushProgress();
    };
  }, [flushProgress]);

  useEffect(() => {
    performanceSamplesRef.current = [];
  }, [raceStartMs, code]);

  /** Baseline at t=0 so fast races still get ≥2 points; SVG polylines need a segment. */
  useEffect(() => {
    if (!typingPhase || finished || raceStartMs == null) return;
    const baseline = buildPerformanceSample(raceStartMs, 0, 0, raceStartMs);
    performanceSamplesRef.current = [baseline];
    void updateMemberRaceProgress(code, userId, {
      performanceSamples: performanceSamplesRef.current,
    }).catch((e) => {
      onErrorRef.current(
        e instanceof Error ? e.message : "Could not sync chart data.",
      );
    });
  }, [typingPhase, finished, raceStartMs, code, userId]);

  useEffect(() => {
    if (!typingPhase || finished || raceStartMs == null) return;
    const id = window.setInterval(() => {
      const ti = localIndexRef.current;
      const er = localErrorsRef.current;
      const sample = buildPerformanceSample(raceStartMs, ti, er);
      performanceSamplesRef.current = appendPerformanceSample(
        performanceSamplesRef.current,
        sample,
      );
      void updateMemberRaceProgress(code, userId, {
        performanceSamples: performanceSamplesRef.current,
      }).catch((e) => {
        onErrorRef.current(
          e instanceof Error ? e.message : "Could not sync chart data.",
        );
      });
    }, PERFORMANCE_SAMPLE_MS);
    return () => clearInterval(id);
  }, [typingPhase, finished, raceStartMs, code, userId]);

  const completeRace = useCallback(async () => {
    if (raceStartMs == null || !passage.length) return;
    const end = Date.now();
    const duration = Math.max(1, end - raceStartMs);
    const errors = localErrorsRef.current;
    const wpm = computeWpm(passage.length, duration);
    const accuracy = computeAccuracy(passage.length, errors);
    if (performanceSamplesRef.current.length === 0) {
      performanceSamplesRef.current = [
        buildPerformanceSample(raceStartMs, 0, 0, raceStartMs),
      ];
    }
    performanceSamplesRef.current = appendPerformanceSample(
      performanceSamplesRef.current,
      {
        offsetMs: Math.max(0, end - raceStartMs),
        wpm,
        accuracy,
      },
    );
    try {
      await updateMemberRaceProgress(code, userId, {
        typedIndex: passage.length,
        errorCount: errors,
        finishedAt: Timestamp.fromMillis(end),
        wpm,
        accuracy,
        performanceSamples: performanceSamplesRef.current,
      });
    } catch {
      onErrorRef.current("Could not save your result.");
    }
  }, [raceStartMs, passage.length, code, userId]);

  const applyChar = useCallback(
    (ch: string) => {
      if (!typingPhase || finished) return;
      if (ch.length !== 1) return;

      const idx = localIndexRef.current;
      if (idx >= passage.length) return;

      const expected = passage[idx];
      if (ch === expected) {
        const next = idx + 1;
        setLocalIndex(next);
        localIndexRef.current = next;
        scheduleFlush({ typedIndex: next, errorCount: localErrorsRef.current });
        if (next >= passage.length) {
          void completeRace();
        }
      } else {
        setLocalErrors((er) => {
          const n = er + 1;
          localErrorsRef.current = n;
          scheduleFlush({ typedIndex: idx, errorCount: n });
          return n;
        });
      }
    },
    [typingPhase, finished, passage, scheduleFlush, completeRace],
  );

  const onTypingInput = useCallback(
    (e: React.FormEvent<HTMLInputElement>) => {
      if (!typingPhase || finished) return;
      const native = e.nativeEvent as InputEvent;
      if (native.isComposing) return;

      const el = e.currentTarget;

      if (
        native.inputType === "deleteContentBackward" ||
        native.inputType === "deleteContentForward"
      ) {
        el.value = "";
        return;
      }

      let payload = "";
      if (native.inputType === "insertText" && native.data) {
        payload = native.data;
      } else {
        payload = el.value;
      }

      for (const ch of payload) {
        if (ch.length === 1) applyChar(ch);
      }
      el.value = "";
    },
    [typingPhase, finished, applyChar],
  );

  const onTypingKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (!typingPhase || finished) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Tab") {
        e.preventDefault();
      }
      if (e.key === "Backspace" || e.key === "Escape") {
        e.preventDefault();
      }
    },
    [typingPhase, finished],
  );

  const spans = useMemo(() => {
    return passage.split("").map((ch, i) => {
      let cls =
        "rounded-sm px-0.5 transition-colors ";
      if (i < localIndex) {
        cls += "text-emerald-600 dark:text-emerald-400";
      } else if (i === localIndex) {
        cls += "bg-amber-200/90 text-zinc-900 dark:bg-amber-500/40 dark:text-zinc-50";
      } else {
        cls += "text-zinc-500 dark:text-zinc-500";
      }
      return (
        <span key={i} className={cls}>
          {ch}
        </span>
      );
    });
  }, [passage, localIndex]);

  if (finished) {
    return (
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        You finished. Waiting for others…
      </p>
    );
  }

  return (
    <div className="w-full max-w-full min-w-0 space-y-4">
      <div className="relative w-full max-w-full min-w-0">
        <input
          ref={inputRef}
          type="text"
          inputMode="text"
          enterKeyHint="done"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-label="Type the passage"
          className="absolute inset-0 z-10 box-border min-h-[5rem] w-full min-w-0 cursor-text rounded-xl border-0 bg-transparent p-4 text-base leading-relaxed text-transparent caret-transparent outline-none [font-size:max(16px,1rem)]"
          onInput={onTypingInput}
          onKeyDown={onTypingKeyDown}
        />
        <div
          className="pointer-events-none relative z-0 min-h-[5rem] w-full max-w-full min-w-0 break-words rounded-xl border border-zinc-200 bg-white p-4 text-lg leading-relaxed tracking-wide text-zinc-900 shadow-inner [overflow-wrap:anywhere] dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
          aria-hidden
        >
          {spans}
        </div>
      </div>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        Wrong keys count toward accuracy. Tap the passage and type - no backspace in
        this build.
      </p>
    </div>
  );
}

export type ResultRow = RaceResultRow;

export function buildResults(
  room: RoomDocument,
  members: Record<string, MemberDocument>,
): RaceResultRow[] {
  if (room.status === "done" && room.resultsSnapshot?.length) {
    return room.resultsSnapshot.map((r) => ({ ...r }));
  }
  const passageLen = room.passageText?.length ?? 0;
  return computeRaceResultRows(passageLen, members);
}

export function RoomResults({
  room,
  members,
}: {
  room: RoomDocument;
  members: Record<string, MemberDocument>;
}) {
  const rows = useMemo(
    () => buildResults(room, members),
    [room, members],
  );
  const winner = rows[0];
  const seriesByUid = useMemo(
    () => getPerformanceSeriesMap(room, members),
    [room, members],
  );
  const showChart =
    room.status === "done" && Object.keys(seriesByUid).length > 0;

  return (
    <div className="w-full min-w-0 max-w-full space-y-4">
      {winner ? (
        <p className="break-words px-0.5 text-center text-lg font-medium text-zinc-900 dark:text-zinc-50">
          Winner: {winner.label}{" "}
          <span className="text-zinc-500 dark:text-zinc-400">
            ({winner.wpm} WPM)
          </span>
        </p>
      ) : null}
      <div
        className="min-w-0 max-w-full overflow-x-auto overscroll-x-contain rounded-xl border border-zinc-200 [-webkit-overflow-scrolling:touch] dark:border-zinc-800"
        role="region"
        aria-label="Race results"
      >
        <table className="w-max min-w-full border-collapse text-left text-sm">
          <thead className="bg-zinc-100 text-xs font-medium uppercase text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400">
            <tr>
              <th className="whitespace-nowrap px-3 py-2 sm:px-4">#</th>
              <th className="min-w-[8rem] px-3 py-2 sm:px-4">Player</th>
              <th className="whitespace-nowrap px-3 py-2 sm:px-4">WPM</th>
              <th className="whitespace-nowrap px-3 py-2 sm:px-4">Accuracy</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.uid}
                className="border-t border-zinc-100 dark:border-zinc-800"
              >
                <td className="whitespace-nowrap px-3 py-2 tabular-nums text-zinc-500 sm:px-4">
                  {r.rank}
                </td>
                <td className="max-w-[min(70vw,20rem)] px-3 py-2 break-words text-zinc-900 sm:max-w-none sm:px-4 dark:text-zinc-100">
                  {r.label}
                  {r.uid === room.hostId ? (
                    <span className="ml-2 text-xs text-zinc-500">(host)</span>
                  ) : null}
                  {isTypingBotUid(r.uid) ? (
                    <span className="ml-2 text-xs text-zinc-500">(bot)</span>
                  ) : null}
                </td>
                <td className="whitespace-nowrap px-3 py-2 tabular-nums sm:px-4">
                  {r.wpm}
                </td>
                <td className="whitespace-nowrap px-3 py-2 tabular-nums sm:px-4">
                  {r.accuracy}%
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {showChart ? (
        <RacePerformanceChart rows={rows} seriesByUid={seriesByUid} />
      ) : null}
    </div>
  );
}
