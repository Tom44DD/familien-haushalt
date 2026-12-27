import type { ChoreTask, StreakGoal } from "@/types/household";
import { isPauseActive } from "@/lib/streakPause";

export type TaskWithPause = ChoreTask & {
  skippedDates?: string[];
  streak?: ChoreTask["streak"] & { pausedUntil?: string };
};

export type GoalWithPause = StreakGoal & {
  paused?: boolean;
  pausedUntil?: string;
};

export function isTaskStreakPausedNow(
  task: ChoreTask,
  globalPaused: boolean,
  globalPausedUntil: string | undefined,
  streakGoals: GoalWithPause[],
  todayKey: string
): boolean {
  if (isPauseActive(globalPaused, globalPausedUntil, todayKey)) return true;

  const normalizedTitle = (task.title ?? "").trim().toLowerCase();
  const pausedByGoal = streakGoals.some((goal) => {
    if (!isPauseActive(goal.paused, goal.pausedUntil, todayKey)) return false;
    if (goal.taskId && goal.taskId === task.id) return true;
    return (
      Boolean(normalizedTitle) &&
      (goal.title ?? "").trim().toLowerCase() === normalizedTitle
    );
  });
  if (pausedByGoal) return true;

  const streak = (task as TaskWithPause).streak;
  if (!streak?.enabled) return false;
  return isPauseActive(streak.paused, streak.pausedUntil, todayKey);
}

export function collectExpiredPauseTargets(params: {
  globalPaused: boolean;
  globalPausedUntil?: string;
  streakGoals: GoalWithPause[];
  tasks: ChoreTask[];
  todayKey: string;
}) {
  const { globalPaused, globalPausedUntil, streakGoals, tasks, todayKey } =
    params;

  const globalPauseActive = isPauseActive(
    globalPaused,
    globalPausedUntil,
    todayKey
  );
  const expiredGlobalPause =
    Boolean(globalPaused) && Boolean(globalPausedUntil) && !globalPauseActive;

  const expiredGoalIds = streakGoals
    .filter(
      (g) =>
        Boolean(g.paused) &&
        Boolean(g.pausedUntil) &&
        !isPauseActive(g.paused, g.pausedUntil, todayKey)
    )
    .map((g) => g.id);

  const expiredTaskIds = tasks
    .filter((t) => {
      const s = (t as TaskWithPause).streak;
      return (
        Boolean(s?.enabled) &&
        Boolean(s?.paused) &&
        Boolean(s?.pausedUntil) &&
        !isPauseActive(s?.paused, s?.pausedUntil, todayKey)
      );
    })
    .map((t) => t.id);

  return {
    globalPauseActive,
    expiredGlobalPause,
    expiredGoalIds,
    expiredTaskIds,
    hasExpiredPause:
      expiredGlobalPause || expiredGoalIds.length > 0 || expiredTaskIds.length > 0,
  };
}