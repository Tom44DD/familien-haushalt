"use client";

import { useEffect, useMemo, useRef } from "react";
import { appendActivityLog } from "@/lib/activityLog";
import { applyDueChoreResets } from "@/lib/choreReset";
import { getBerlinTodayKey, isPauseActive } from "@/lib/streakPause";
import {
  collectExpiredPauseTargets,
  type GoalWithPause,
} from "@/lib/streakPauseState";
import {
  getCadencePeriodKey,
  isCustomTaskDueOnDate,
  shouldResetTaskStreakOnDate,
} from "@/lib/taskCadenceReset";
import type {
  HouseholdState,
  StreakScheduleMode,
  TaskStreakConfig,
} from "@/types/household";

type StreakConfigWithPause = TaskStreakConfig & {
  pausedUntil?: string;
  lastApprovedDate?: string;
};

type StateWithPause = HouseholdState & {
  streakPaused?: boolean;
  streakPauseReason?: string;
  streakPausedAt?: string;
  streakPausedUntil?: string;
  streakScheduleMode?: StreakScheduleMode;
};

type TaskWithSkipHistory = HouseholdState["tasks"][number] & {
  skippedDates?: string[];
  streak?: StreakConfigWithPause;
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
  task: TaskWithSkipHistory,
  now: Date,
  todayKey: string
): boolean {
  if (task.status !== "approved" || task.cadence === "once") {
    return false;
  }
  if (task.cadence === "custom" && !isCustomTaskDueOnDate(task, now)) {
    return false;
  }
  // Wenn heute (Europe/Berlin) bereits genehmigt wurde, nicht reopenen
  if (task.streak?.lastApprovedDate && task.streak.lastApprovedDate >= todayKey) {
    return false;
  }
  const updatedMs = Date.parse(task.updatedAt);
  if (!Number.isFinite(updatedMs)) {
    return false;
  }
  const approvedPeriod = getCadencePeriodKey(
    task.cadence,
    new Date(updatedMs),
    task.recurrence
  );
  const currentPeriod = getCadencePeriodKey(task.cadence, now, task.recurrence);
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
        const recSig = t.recurrence
          ? `${t.recurrence.unit}:${t.recurrence.interval}:${t.recurrence.anchorDate}`
          : "";
        return `${t.id}:${t.status}:${t.cadence}:${recSig}:${skipSig}:${t.streak?.count ?? 0}:${t.streak?.lastApprovedDate ?? ""}:${t.streak?.paused ? 1 : 0}:${taskWithSkip.streak?.pausedUntil ?? ""}:${t.streak?.scheduleMode ?? ""}`;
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
      isApprovedOutsideCurrentPeriod(t as TaskWithSkipHistory, now, todayKey)
    ).length;
    const customStreakResetCount = state.tasks.filter((t) => {
      if (t.cadence !== "custom" || !t.streak?.enabled) return false;
      const s = (t as TaskWithSkipHistory).streak;
      if (s?.lastApprovedDate && s.lastApprovedDate >= todayKey) return false;
      const taskPaused = isPauseActive(s?.paused, s?.pausedUntil, todayKey);
      return shouldResetTaskStreakOnDate(t, todayKey, {
        isPausedNow: globalPauseActive || taskPaused,
        scheduleMode: t.streak.scheduleMode ?? scheduleMode,
      });
    }).length;
    const totalResetCount =
      dueResetCount + periodReopenCount + customStreakResetCount;

    if (totalResetCount === 0 && !hasExpiredPause) return;

    let appliedResetCount = 0;
    let appliedPauseCleared = false;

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

        let goalPauseCleared = false;
        const nextGoals = (prev.streakGoals ?? []).map((g) => {
          const gWithUntil = g as GoalWithPause;
          if (
            gWithUntil.paused &&
            gWithUntil.pausedUntil &&
            !isPauseActive(gWithUntil.paused, gWithUntil.pausedUntil, todayKey)
          ) {
            goalPauseCleared = true;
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
        let customStreakResetAppliedCount = 0;
        let taskPauseCleared = false;

        const nextTasks = result.tasks.map((t) => {
          const taskMeta = t as TaskWithSkipHistory;
          const s = taskMeta.streak;
          const shouldClearTaskPause = Boolean(
            s?.enabled &&
              s.paused &&
              s.pausedUntil &&
              !isPauseActive(s.paused, s.pausedUntil, todayKey)
          );
          if (shouldClearTaskPause) {
            taskPauseCleared = true;
          }

          const unpausedStreak: StreakConfigWithPause | undefined =
            shouldClearTaskPause && s
              ? {
                  ...s,
                  paused: false,
                  pauseReason: undefined,
                  pausedAt: undefined,
                  pausedUntil: undefined,
                }
              : s;

          let nextStreak = unpausedStreak;
          if (t.cadence === "custom" && nextStreak?.enabled) {
            const approvedTodayOrLater =
              Boolean(nextStreak.lastApprovedDate) &&
              String(nextStreak.lastApprovedDate) >= todayKey;
            const taskPaused = isPauseActive(
              nextStreak.paused,
              nextStreak.pausedUntil,
              todayKey
            );
            const shouldReset =
              !approvedTodayOrLater &&
              shouldResetTaskStreakOnDate(
                { ...t, streak: nextStreak },
                todayKey,
                {
                  isPausedNow: prevGlobalActive || taskPaused,
                  scheduleMode:
                    nextStreak.scheduleMode ??
                    prevWithPause.streakScheduleMode ??
                    "daily",
                }
              );
            if (shouldReset) {
              customStreakResetAppliedCount += 1;
              nextStreak = {
                ...nextStreak,
                count: 0,
              };
            }
          }

          if (isApprovedOutsideCurrentPeriod(taskMeta, cycleNow, todayKey)) {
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

        const effectiveResetCount =
          result.resetCount + reopenedCount + customStreakResetAppliedCount;
        const clearGlobal =
          Boolean(prevWithPause.streakPaused) &&
          Boolean(prevWithPause.streakPausedUntil) &&
          !prevGlobalActive;

        const pauseCleared = clearGlobal || goalPauseCleared || taskPauseCleared;
        const changedTasks =
          effectiveResetCount > 0 ||
          nextTasks.some((t, i) => t !== prev.tasks[i]);

        if (!pauseCleared && !goalPauseCleared && !changedTasks) return prev;

        appliedResetCount = effectiveResetCount;
        appliedPauseCleared = pauseCleared;

        let nextLog = prev.activityLog;
        if (effectiveResetCount > 0) {
          nextLog = appendActivityLog(nextLog, {
            actorId: "system",
            actorName: "System",
            category: "system",
            message: `${effectiveResetCount} wiederkehrende Aufgabe(n) automatisch zurückgesetzt.`,
          });
        }
        if (pauseCleared) {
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
      if (appliedResetCount > 0) {
        onResetNotice(
          `${appliedResetCount} wiederkehrende Aufgabe(n) automatisch zurückgesetzt.`
        );
      } else if (appliedPauseCleared) {
        onResetNotice("Abgelaufene Streak-Pause automatisch beendet.");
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