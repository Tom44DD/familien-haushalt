"use client";

import { useEffect, useMemo, useRef } from "react";
import { appendActivityLog } from "@/lib/activityLog";
import { applyDueChoreResets } from "@/lib/choreReset";
import { getBerlinTodayKey, isPauseActive } from "@/lib/streakPause";
import {
  collectExpiredPauseTargets,
  type GoalWithPause,
  type TaskWithPause,
} from "@/lib/streakPauseState";
import type { HouseholdState, StreakScheduleMode } from "@/types/household";

type StateWithPause = HouseholdState & {
  streakPaused?: boolean;
  streakPauseReason?: string;
  streakPausedAt?: string;
  streakPausedUntil?: string;
  streakScheduleMode?: StreakScheduleMode;
};

type CommitStateFn = (
  updater: (prev: HouseholdState) => HouseholdState
) => void | Promise<void>;

interface UseStreakAutoResetParams {
  mounted: boolean;
  state: HouseholdState;
  commitState: CommitStateFn;
  onResetNotice: (message: string) => void;
  resetSignatureRef?: React.MutableRefObject<string | null>;
}

export function useStreakAutoReset({
  mounted,
  state,
  commitState,
  onResetNotice,
  resetSignatureRef,
}: UseStreakAutoResetParams) {
  const internalSignatureRef = useRef<string | null>(null);
  const signatureRef = resetSignatureRef ?? internalSignatureRef;

  const stateWithPause = state as StateWithPause;
  const globalPaused = Boolean(stateWithPause.streakPaused);
  const globalPausedUntil = stateWithPause.streakPausedUntil;
  const scheduleMode = stateWithPause.streakScheduleMode ?? "daily";
  const streakGoalsWithPause = useMemo(
    () => (state.streakGoals ?? []) as GoalWithPause[],
    [state.streakGoals]
  );

  useEffect(() => {
    if (!mounted) return;

    const todayKey = getBerlinTodayKey();
    const {
      globalPauseActive,
      expiredGlobalPause,
      expiredGoalIds,
      expiredTaskIds,
      hasExpiredPause,
    } = collectExpiredPauseTargets({
      globalPaused,
      globalPausedUntil,
      streakGoals: streakGoalsWithPause,
      tasks: state.tasks,
      todayKey,
    });

    const resetOptions = {
      globalPaused: globalPauseActive,
      globalScheduleMode: scheduleMode,
    };

    const signature = [
      todayKey,
      globalPauseActive ? "1" : "0",
      globalPausedUntil ?? "",
      expiredGlobalPause ? "exp" : "ok",
      expiredGoalIds.join(","),
      expiredTaskIds.join(","),
      scheduleMode,
      ...state.tasks.map(
        (t) =>
          `${t.id}:${t.status}:${t.cadence}:${t.updatedAt}:${t.streak?.count ?? 0}:${t.streak?.paused ? 1 : 0}:${(t as TaskWithPause).streak?.pausedUntil ?? ""}:${t.streak?.scheduleMode ?? ""}`
      ),
    ].join("|");

    if (signatureRef.current === signature) return;
    signatureRef.current = signature;

    const { resetCount } = applyDueChoreResets(
      state.tasks,
      new Date(),
      resetOptions
    );

    if (resetCount === 0 && !hasExpiredPause) return;

    void Promise.resolve(
      commitState((prev) => {
        const prevWithPause = prev as StateWithPause;
        const prevGlobalActive = isPauseActive(
          Boolean(prevWithPause.streakPaused),
          prevWithPause.streakPausedUntil,
          todayKey
        );
        const result = applyDueChoreResets(prev.tasks, new Date(), {
          globalPaused: prevGlobalActive,
          globalScheduleMode: prevWithPause.streakScheduleMode ?? "daily",
        });

        const nextGoals = (prev.streakGoals ?? []).map((g) => {
          const gWithUntil = g as GoalWithPause;
          if (
            gWithUntil.paused &&
            gWithUntil.pausedUntil &&
            !isPauseActive(gWithUntil.paused, gWithUntil.pausedUntil, todayKey)
          ) {
            return {
              ...g,
              paused: false,
              pauseReason: undefined,
              pausedAt: undefined,
              pausedUntil: undefined,
            };
          }
          return g;
        });

        const nextTasks = result.tasks.map((t) => {
          const s = (t as TaskWithPause).streak;
          if (
            s?.enabled &&
            s.paused &&
            s.pausedUntil &&
            !isPauseActive(s.paused, s.pausedUntil, todayKey)
          ) {
            return {
              ...t,
              streak: {
                ...s,
                paused: false,
                pauseReason: undefined,
                pausedAt: undefined,
                pausedUntil: undefined,
              },
            };
          }
          return t;
        });

        const clearGlobal =
          Boolean(prevWithPause.streakPaused) &&
          Boolean(prevWithPause.streakPausedUntil) &&
          !prevGlobalActive;

        const changedGoals = nextGoals.some(
          (g, i) => g !== (prev.streakGoals ?? [])[i]
        );
        const changedTasks =
          result.resetCount > 0 ||
          nextTasks.some((t, i) => t !== prev.tasks[i]);

        if (!clearGlobal && !changedGoals && !changedTasks) return prev;

        let nextLog = prev.activityLog;
        if (result.resetCount > 0) {
          nextLog = appendActivityLog(nextLog, {
            actorId: "system",
            actorName: "System",
            category: "system",
            message: `${result.resetCount} wiederkehrende Aufgabe(n) automatisch zurückgesetzt.`,
          });
        }
        if (clearGlobal || changedGoals || changedTasks) {
          nextLog = appendActivityLog(nextLog, {
            actorId: "system",
            actorName: "System",
            category: "system",
            message: "Abgelaufene Streak-Pause automatisch beendet.",
          });
        }

        return {
          ...prev,
          ...(clearGlobal
            ? {
                streakPaused: false,
                streakPauseReason: undefined,
                streakPausedAt: undefined,
                streakPausedUntil: undefined,
              }
            : {}),
          streakGoals: nextGoals,
          tasks: nextTasks,
          activityLog: nextLog,
        } as HouseholdState;
      })
    ).then(() => {
      if (resetCount > 0) {
        onResetNotice(
          `${resetCount} wiederkehrende Aufgabe(n) automatisch zurückgesetzt.`
        );
      }
    });
  }, [
    mounted,
    state.tasks,
    streakGoalsWithPause,
    globalPaused,
    globalPausedUntil,
    scheduleMode,
    commitState,
    onResetNotice,
    signatureRef,
  ]);
}