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
import { getCadencePeriodKey } from "@/lib/taskCadenceReset";
import type { HouseholdState, StreakScheduleMode } from "@/types/household";

type StateWithPause = HouseholdState & {
  streakPaused?: boolean;
  streakPauseReason?: string;
  streakPausedAt?: string;
  streakPausedUntil?: string;
  streakScheduleMode?: StreakScheduleMode;
};

type TaskWithSkipHistory = HouseholdState["tasks"][number] & {
  skippedDates?: string[];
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

function isApprovedOutsideCurrentPeriod(
  task: HouseholdState["tasks"][number],
  now: Date
): boolean {
  if (task.status !== "approved" || task.cadence === "once") {
    return false;
  }
  const updatedMs = Date.parse(task.updatedAt);
  if (!Number.isFinite(updatedMs)) {
    return false;
  }
  const approvedPeriod = getCadencePeriodKey(task.cadence, new Date(updatedMs));
  const currentPeriod = getCadencePeriodKey(task.cadence, now);
  return approvedPeriod !== currentPeriod;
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

    const now = new Date();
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
      ...state.tasks.map((t) => {
        const taskWithSkip = t as TaskWithSkipHistory;
        const skipSig = [
          t.skippedDate ?? "",
          ...(taskWithSkip.skippedDates ?? []),
        ].join(",");
        return `${t.id}:${t.status}:${t.cadence}:${t.updatedAt}:${skipSig}:${t.streak?.count ?? 0}:${t.streak?.paused ? 1 : 0}:${(t as TaskWithPause).streak?.pausedUntil ?? ""}:${t.streak?.scheduleMode ?? ""}`;
      }),
    ].join("|");

    if (signatureRef.current === signature) return;
    signatureRef.current = signature;

    const { resetCount: dueResetCount } = applyDueChoreResets(
      state.tasks,
      now,
      resetOptions
    );
    const periodReopenCount = state.tasks.filter((t) =>
      isApprovedOutsideCurrentPeriod(t, now)
    ).length;
    const totalResetCount = dueResetCount + periodReopenCount;

    if (totalResetCount === 0 && !hasExpiredPause) return;

    void Promise.resolve(
      commitState((prev) => {
        const cycleNow = new Date();
        const prevWithPause = prev as StateWithPause;
        const prevGlobalActive = isPauseActive(
          Boolean(prevWithPause.streakPaused),
          prevWithPause.streakPausedUntil,
          todayKey
        );
        const result = applyDueChoreResets(prev.tasks, cycleNow, {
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

        let reopenedCount = 0;
        const nextTasks = result.tasks.map((t) => {
          const s = (t as TaskWithPause).streak;
          const nextStreak =
            s?.enabled &&
            s.paused &&
            s.pausedUntil &&
            !isPauseActive(s.paused, s.pausedUntil, todayKey)
              ? {
                  ...s,
                  paused: false,
                  pauseReason: undefined,
                  pausedAt: undefined,
                  pausedUntil: undefined,
                }
              : t.streak;

          if (isApprovedOutsideCurrentPeriod(t, cycleNow)) {
            reopenedCount += 1;
            return {
              ...t,
              status: "open" as const,
              completedById: undefined,
              approvedById: undefined,
              updatedAt: cycleNow.toISOString(),
              ...(nextStreak !== undefined ? { streak: nextStreak } : {}),
            };
          }

          if (nextStreak !== t.streak) {
            return { ...t, streak: nextStreak };
          }
          return t;
        });

        const effectiveResetCount = result.resetCount + reopenedCount;
        const clearGlobal =
          Boolean(prevWithPause.streakPaused) &&
          Boolean(prevWithPause.streakPausedUntil) &&
          !prevGlobalActive;

        const changedGoals = nextGoals.some(
          (g, i) => g !== (prev.streakGoals ?? [])[i]
        );
        const changedTasks =
          effectiveResetCount > 0 ||
          nextTasks.some((t, i) => t !== prev.tasks[i]);

        if (!clearGlobal && !changedGoals && !changedTasks) return prev;

        let nextLog = prev.activityLog;
        if (effectiveResetCount > 0) {
          nextLog = appendActivityLog(nextLog, {
            actorId: "system",
            actorName: "System",
            category: "system",
            message: `${effectiveResetCount} wiederkehrende Aufgabe(n) automatisch zurückgesetzt.`,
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
      if (totalResetCount > 0) {
        onResetNotice(
          `${totalResetCount} wiederkehrende Aufgabe(n) automatisch zurückgesetzt.`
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