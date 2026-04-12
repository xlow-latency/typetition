"use client";

import { Timestamp } from "firebase/firestore";
import { useCallback, useEffect, useRef } from "react";
import type {
  MemberDocument,
  PerformanceSample,
  RoomDocument,
} from "@/lib/rooms/types";
import {
  updateMemberRaceProgress,
  type MemberRacePatch,
} from "@/lib/rooms/room-service";
import { isTypingBotUid } from "@/lib/typing/bot-ids";
import {
  botMsForNextKey,
  computeBotFinishStats,
  effectiveBotWpm,
  msPerCharFromWpm,
  shouldBotMistype,
} from "@/lib/typing/bot-runtime";
import {
  appendPerformanceSample,
  buildPerformanceSample,
} from "@/lib/typing/performance-samples";
import { getRaceStartMs } from "@/lib/typing/race-time";

const FLUSH_MS = 200;
const BOT_SAMPLE_MS = 500;

/** Min steps per tick; dynamic cap scales up when we’re behind schedule (throttled tab, late mount). */
const MIN_KEYS_PER_TICK = 12;
const MAX_KEYS_PER_TICK = 900;

type BotSim = {
  localIdx: number;
  localErrors: number;
  nextKeyAt: number;
  stepIndex: number;
};

type HostBotRaceDriverProps = {
  code: string;
  room: RoomDocument;
  members: Record<string, MemberDocument>;
  hostUserId: string;
  onError: (message: string) => void;
};

/**
 * Runs on the host's tab: advances synthetic members (`typbot_*`) through the passage
 * and syncs progress to Firestore (rules allow the host to update bot member docs).
 */
export function HostBotRaceDriver({
  code,
  room,
  members,
  hostUserId,
  onError,
}: HostBotRaceDriverProps) {
  const passage = room.passageText ?? "";
  const raceStartMs = getRaceStartMs(room);

  const membersRef = useRef(members);
  useEffect(() => {
    membersRef.current = members;
  }, [members]);

  const simRef = useRef<Record<string, BotSim>>({});
  const botSamplesRef = useRef<Record<string, PerformanceSample[]>>({});
  const completedRef = useRef<Set<string>>(new Set());
  const pendingByUid = useRef<Record<string, MemberRacePatch>>({});
  const flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const flushProgress = useCallback(() => {
    const pending = pendingByUid.current;
    pendingByUid.current = {};
    flushTimerRef.current = null;
    const entries = Object.entries(pending);
    if (entries.length === 0) return;
    void Promise.all(
      entries.map(([uid, patch]) =>
        updateMemberRaceProgress(code, uid, patch).catch((e) => {
          onErrorRef.current(
            e instanceof Error ? e.message : "Could not sync bot progress.",
          );
        }),
      ),
    );
  }, [code]);

  const schedulePatch = useCallback(
    (uid: string, patch: MemberRacePatch, immediate: boolean) => {
      pendingByUid.current[uid] = { ...pendingByUid.current[uid], ...patch };
      if (immediate) {
        if (flushTimerRef.current) {
          clearTimeout(flushTimerRef.current);
          flushTimerRef.current = null;
        }
        flushProgress();
        return;
      }
      if (!flushTimerRef.current) {
        flushTimerRef.current = setTimeout(() => {
          flushProgress();
        }, FLUSH_MS);
      }
    },
    [flushProgress],
  );

  useEffect(() => {
    simRef.current = {};
    botSamplesRef.current = {};
    completedRef.current = new Set();
  }, [raceStartMs, code]);

  useEffect(() => {
    if (room.hostId !== hostUserId) return;
    if (room.status !== "racing" || !passage.length || raceStartMs == null) return;

    const sampleTick = () => {
      const now = Date.now();
      for (const uid of Object.keys(simRef.current)) {
        if (!isTypingBotUid(uid)) continue;
        if (completedRef.current.has(uid)) continue;
        const sim = simRef.current[uid];
        if (!sim) continue;
        if (!botSamplesRef.current[uid]?.length) {
          botSamplesRef.current[uid] = [
            buildPerformanceSample(raceStartMs, 0, 0, raceStartMs),
          ];
        }
        const sample = buildPerformanceSample(
          raceStartMs,
          sim.localIdx,
          sim.localErrors,
          now,
        );
        botSamplesRef.current[uid] = appendPerformanceSample(
          botSamplesRef.current[uid],
          sample,
        );
        void updateMemberRaceProgress(code, uid, {
          performanceSamples: botSamplesRef.current[uid],
        }).catch((e) => {
          onErrorRef.current(
            e instanceof Error ? e.message : "Could not sync bot chart data.",
          );
        });
      }
    };

    const sampleId = window.setInterval(sampleTick, BOT_SAMPLE_MS);
    return () => clearInterval(sampleId);
  }, [room.hostId, hostUserId, room.status, passage.length, raceStartMs, code]);

  useEffect(() => {
    if (room.hostId !== hostUserId) return;
    if (room.status !== "racing" || !passage.length || raceStartMs == null) return;

    const tick = () => {
      const now = Date.now();
      const mem = membersRef.current;

      for (const uid of Object.keys(mem)) {
        if (!isTypingBotUid(uid)) continue;
        if (completedRef.current.has(uid)) continue;

        const m = mem[uid];
        if (m.finishedAt) {
          completedRef.current.add(uid);
          continue;
        }

        const wpm = effectiveBotWpm(uid, m);
        const baseMs = msPerCharFromWpm(wpm);

        let sim = simRef.current[uid];
        if (!sim) {
          const idx = m.typedIndex ?? 0;
          const err = m.errorCount ?? 0;
          sim = {
            localIdx: idx,
            localErrors: err,
            nextKeyAt: raceStartMs + (idx + err) * baseMs * 0.9,
            stepIndex: idx + err,
          };
          simRef.current[uid] = sim;
        } else {
          const rIdx = m.typedIndex ?? 0;
          const rErr = m.errorCount ?? 0;
          if (rIdx > sim.localIdx) {
            sim.localIdx = rIdx;
            // Don’t leave nextKeyAt in the future after jumping forward — that stalls the loop.
            sim.nextKeyAt = Math.min(sim.nextKeyAt, now);
          }
          if (rErr > sim.localErrors) sim.localErrors = rErr;
        }

        const simActive = simRef.current[uid];
        if (!simActive) continue;

        const backlogMs = Math.max(0, now - simActive.nextKeyAt);
        const maxSteps =
          backlogMs <= baseMs * 2
            ? MIN_KEYS_PER_TICK
            : Math.min(
                MAX_KEYS_PER_TICK,
                MIN_KEYS_PER_TICK + Math.ceil(backlogMs / Math.max(40, baseMs * 0.45)),
              );

        let progressed = false;
        let guard = 0;
        while (
          now >= simActive.nextKeyAt &&
          simActive.localIdx < passage.length &&
          guard < maxSteps
        ) {
          guard += 1;
          progressed = true;
          if (shouldBotMistype(uid, simActive.stepIndex, m)) {
            simActive.localErrors += 1;
          } else {
            simActive.localIdx += 1;
          }
          simActive.stepIndex += 1;
          simActive.nextKeyAt += botMsForNextKey(
            uid,
            simActive.stepIndex,
            baseMs,
          );
        }

        if (simActive.localIdx >= passage.length) {
          const { wpm: w, accuracy } = computeBotFinishStats(
            passage.length,
            simActive.localErrors,
            raceStartMs,
            now,
          );
          completedRef.current.add(uid);
          if (!botSamplesRef.current[uid]?.length) {
            botSamplesRef.current[uid] = [
              buildPerformanceSample(raceStartMs, 0, 0, raceStartMs),
            ];
          }
          botSamplesRef.current[uid] = appendPerformanceSample(
            botSamplesRef.current[uid],
            {
              offsetMs: Math.max(0, now - raceStartMs),
              wpm: w,
              accuracy,
            },
          );
          schedulePatch(
            uid,
            {
              typedIndex: passage.length,
              errorCount: simActive.localErrors,
              finishedAt: Timestamp.fromMillis(now),
              wpm: w,
              accuracy,
              performanceSamples: botSamplesRef.current[uid],
            },
            true,
          );
          continue;
        }

        if (progressed) {
          schedulePatch(
            uid,
            {
              typedIndex: simActive.localIdx,
              errorCount: simActive.localErrors,
            },
            false,
          );
        }
      }
    };

    const id = window.setInterval(tick, 80);

    const onVisible = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(id);
      if (flushTimerRef.current) {
        clearTimeout(flushTimerRef.current);
        flushTimerRef.current = null;
      }
      flushProgress();
    };
  }, [
    room.hostId,
    hostUserId,
    room.status,
    passage,
    raceStartMs,
    code,
    schedulePatch,
    flushProgress,
  ]);

  return null;
}
