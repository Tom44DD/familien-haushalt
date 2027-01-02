"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import type { CreateTaskInput } from "@/components/CreateTaskForm";
import type { ChoreTemplate } from "@/data/choreTemplates";
import type { RewardCatalogItem } from "@/data/rewardCatalog";
import type {
  Cadence,
  FamilyMember,
  HouseholdState,
  RewardType,
  StreakGoal,
  StreakScheduleMode,
  TaskRecurrence,
  TaskStreakConfig,
  WishGoal,
} from "@/types/household";
import { appendActivityLog } from "@/lib/activityLog";
import {
  getBerlinTodayKey,
  isPauseActive,
  type StreakMilestoneReward,
  type StreakRewardType,
} from "@/lib/streakPause";
import {
  applyDeleteRedemption,
  applyFulfillRedemption,
  applyRejectRedemption,
  applyRequestReward,
  applyRequestScreenTime,
  applyRevertFulfilledRedemption,
} from "./actions/redemptionActions";
import {
  applyClaimStreakGoalBonus,
  applyClaimStreakMilestoneBonus,
  applyDeleteCustomRewardItem,
  applyDeleteStreakGoal,
  applyDeleteWishGoal,
  applyHideDefaultRewardItem,
  applyResetDemo,
  applySaveCustomRewardItem,
  applySaveStreakGoal,
  applySaveWishGoal,
  applySetActiveWishGoal,
} from "./actions/rewardActions";
import {
  applyApproveTask,
  applyCreateTask,
  applyDeleteCatalogTemplate,
  applyDeleteCustomTemplate,
  applyDeleteTask,
  applyHideTemplate,
  applyManualReset,
  applyMarkTaskCompleted,
  applyReopenTask,
  applySaveCustomTemplate,
  applySkipTaskToday,
  applyUnskipTaskToday,
  applyUpdateTask,
} from "./actions/taskActions";

type CommitState = (
  updater: (prev: HouseholdState) => HouseholdState
) => void | Promise<void>;

type StreakGoalInput = Omit<StreakGoal, "id"> & {
  id?: string;
  rewardType?: RewardType;
  milestones?: number[];
  claimedMilestones?: number[];
  milestoneRewards?: Record<number, StreakMilestoneReward>;
  scheduleMode?: StreakScheduleMode;
  paused?: boolean;
  pauseReason?: string;
  pausedAt?: string;
  pausedUntil?: string;
};

type PushNotifyPayload =
  | {
      event: "task_completed";
      actorName: string;
      taskTitle: string;
    }
  | {
      event: "reward_requested";
      actorName: string;
      label: string;
    }
  | {
      event: "task_assigned";
      assigneeId: string;
      taskTitle: string;
      assignedBy: string;
    }
  | {
      event: "daily_completed";
      memberId: string;
      childName: string;
      completedCount: number;
      dateKey: string;
    };

type StateWithStreakPause = HouseholdState & {
  streakPausedUntil?: string;
};

const PARENT_MEMBER_IDS = new Set(["tom", "romina"]);

function isParentAssigneeId(
  assigneeId: string,
  members: FamilyMember[]
): boolean {
  if (PARENT_MEMBER_IDS.has(assigneeId)) return true;
  return members.some((m) => m.id === assigneeId && m.role === "parent");
}

function isTaskStreakPausedNow(
  task: HouseholdState["tasks"][number],
  state: StateWithStreakPause,
  todayKey = getBerlinTodayKey()
): boolean {
  if (!task.streak?.enabled) return false;
  if (isPauseActive(state.streakPaused, state.streakPausedUntil, todayKey)) {
    return true;
  }
  const streakWithUntil = task.streak as TaskStreakConfig & {
    pausedUntil?: string;
  };
  return isPauseActive(
    streakWithUntil.paused,
    streakWithUntil.pausedUntil,
    todayKey
  );
}

async function notifyPush(
  payload: PushNotifyPayload,
  accessToken?: string | null
): Promise<void> {
  if (typeof window === "undefined") return;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  try {
    await fetch("/api/push/notify", {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      keepalive: true,
    });
  } catch {
    // Netzwerkfehler beim Push-Versand ignorieren
  }
}

function collectDailyCompletedPayload(
  prevState: HouseholdState,
  nextState: HouseholdState,
  childMember?: FamilyMember
): Extract<PushNotifyPayload, { event: "daily_completed" }> | null {
  if (typeof window === "undefined") return null;
  const childId = childMember?.id ?? "mia";
  const childName = childMember?.name ?? "Mia";
  const todayKey = getBerlinTodayKey();

  const prevDaily = prevState.tasks.filter(
    (t) =>
      t.cadence === "daily" &&
      (t.assigneeId === childId || t.assigneeId === "any") &&
      t.skippedDate !== todayKey &&
      !isTaskStreakPausedNow(t, prevState as StateWithStreakPause, todayKey)
  );
  const nextDaily = nextState.tasks.filter(
    (t) =>
      t.cadence === "daily" &&
      (t.assigneeId === childId || t.assigneeId === "any") &&
      t.skippedDate !== todayKey &&
      !isTaskStreakPausedNow(t, nextState as StateWithStreakPause, todayKey)
  );

  if (nextDaily.length === 0) return null;

  const hadOpenBefore = prevDaily.some((t) => t.status === "open");
  const allDoneNow = nextDaily.every((t) => t.status !== "open");
  if (!hadOpenBefore || !allDoneNow) return null;

  const storageKey = `household:mia-daily-push-sent:${todayKey}`;
  try {
    if (window.localStorage.getItem(storageKey)) return null;
    window.localStorage.setItem(storageKey, "1");
  } catch {
    // Storage-Fehler ignorieren
  }

  return {
    event: "daily_completed",
    memberId: childId,
    childName,
    completedCount: nextDaily.length,
    dateKey: todayKey,
  };
}

function normalizeStreakRewardType(
  value: RewardType | string | undefined
): StreakRewardType {
  return value === "money_eur" ? "money_eur" : "screen_time_min";
}

function normalizeScheduleMode(
  value: StreakScheduleMode | string | undefined
): StreakScheduleMode {
  return value === "weekdays" ? "weekdays" : "daily";
}

function normalizeMilestoneRewardsMap(
  rewards: Record<number, StreakMilestoneReward> | undefined,
  fallbackType: StreakRewardType
): Record<number, StreakMilestoneReward> | undefined {
  if (!rewards) return undefined;
  const normalized: Record<number, StreakMilestoneReward> = {};
  for (const [key, entry] of Object.entries(rewards)) {
    const days = Number(key);
    if (!Number.isFinite(days) || !entry) continue;
    normalized[days] = {
      rewardType: normalizeStreakRewardType(entry.rewardType ?? fallbackType),
      rewardAmount: Number(entry.rewardAmount),
    };
  }
  return normalized;
}

type UseHouseholdActionsParams = {
  state: HouseholdState;
  members: FamilyMember[];
  childMember?: FamilyMember;
  activeUser: FamilyMember;
  isParent: boolean;
  accessToken?: string | null;
  commitState: CommitState;
  resolveTemplateArea: (inputArea?: string) => ChoreTemplate["area"];
  onCloseEditModal: () => void;
  onResetNotice: (message: string | null) => void;
};

export function useHouseholdActions({
  state,
  members,
  childMember,
  activeUser,
  isParent,
  accessToken,
  commitState,
  resolveTemplateArea,
  onCloseEditModal,
  onResetNotice,
}: UseHouseholdActionsParams) {
  const latestStateRef = useRef(state);

  useEffect(() => {
    latestStateRef.current = state;
  }, [state]);

  const actor = useMemo(
    () => ({ id: activeUser.id, name: activeUser.name }),
    [activeUser.id, activeUser.name]
  );

  const runParent = useCallback(
    (updater: (prev: HouseholdState, now: string) => HouseholdState) => {
      if (!isParent) return;
      const now = new Date().toISOString();
      void commitState((prev) => updater(prev, now));
    },
    [commitState, isParent]
  );

  const runForChildOrParent = useCallback(
    (updater: (prev: HouseholdState, now: string) => HouseholdState) => {
      if (!isParent && !childMember) return;
      const now = new Date().toISOString();
      void commitState((prev) => updater(prev, now));
    },
    [childMember, commitState, isParent]
  );

  const saveCustomRewardItem = useCallback(
    (item: RewardCatalogItem) =>
      runParent((prev, now) =>
        applySaveCustomRewardItem(prev, actor, item, now)
      ),
    [actor, runParent]
  );

  const deleteCustomRewardItem = useCallback(
    (itemId: string) =>
      runParent((prev, now) =>
        applyDeleteCustomRewardItem(prev, actor, itemId, now)
      ),
    [actor, runParent]
  );

  const hideDefaultRewardItem = useCallback(
    (itemId: string) =>
      runParent((prev, now) =>
        applyHideDefaultRewardItem(prev, actor, itemId, now)
      ),
    [actor, runParent]
  );

  const saveWishGoal = useCallback(
    (goal: Omit<WishGoal, "updatedAt">, setAsActive = true) =>
      runParent((prev, now) =>
        applySaveWishGoal(prev, actor, goal, setAsActive, now)
      ),
    [actor, runParent]
  );

  const setActiveWishGoal = useCallback(
    (goalId: string) =>
      runParent((prev, now) => applySetActiveWishGoal(prev, actor, goalId, now)),
    [actor, runParent]
  );

  const deleteWishGoal = useCallback(
    (goalId: string) =>
      runParent((prev, now) => applyDeleteWishGoal(prev, actor, goalId, now)),
    [actor, runParent]
  );

  const saveStreakGoal = useCallback(
    (goal: StreakGoalInput) =>
      runParent((prev, now) => {
        const rewardType = normalizeStreakRewardType(goal.rewardType);
        const scheduleMode = normalizeScheduleMode(
          goal.scheduleMode ?? prev.streakScheduleMode
        );
        const isPaused = Boolean(goal.paused);
        const cleanedUntil = isPaused
          ? goal.pausedUntil?.trim() || undefined
          : undefined;
        const saved = applySaveStreakGoal(
          prev,
          actor,
          {
            ...goal,
            rewardType,
            milestoneRewards: normalizeMilestoneRewardsMap(
              goal.milestoneRewards,
              rewardType
            ),
            scheduleMode,
            paused: isPaused,
            pauseReason: isPaused
              ? goal.pauseReason?.trim() || "Pausiert"
              : undefined,
            pausedAt: isPaused ? goal.pausedAt ?? now : undefined,
            pausedUntil: cleanedUntil,
          },
          now
        );

        const targetId = goal.id;
        const updatedGoals = (saved.streakGoals ?? []).map((g) => {
          if (targetId && g.id !== targetId) return g;
          if (!targetId && g.title !== goal.title.trim()) return g;
          return {
            ...g,
            scheduleMode,
            paused: isPaused,
            pauseReason: isPaused
              ? goal.pauseReason?.trim() || "Pausiert"
              : undefined,
            pausedAt: isPaused ? goal.pausedAt ?? now : undefined,
            pausedUntil: cleanedUntil,
          };
        });

        const updatedTasks = saved.tasks.map((t) => {
          const matchesGoal =
            (goal.taskId && t.id === goal.taskId) ||
            (saved.streakGoals ?? []).some(
              (g) =>
                (targetId ? g.id === targetId : g.title === goal.title.trim()) &&
                g.taskId === t.id
            );
          if (!matchesGoal || !t.streak?.enabled) return t;
          return {
            ...t,
            streak: {
              ...t.streak,
              paused: isPaused,
              pauseReason: isPaused
                ? goal.pauseReason?.trim() || "Pausiert"
                : undefined,
              pausedAt: isPaused ? goal.pausedAt ?? now : undefined,
              pausedUntil: cleanedUntil,
            },
          };
        });

        return {
          ...saved,
          streakGoals: updatedGoals,
          tasks: updatedTasks,
        };
      }),
    [actor, runParent]
  );

  const toggleGlobalStreakPause = useCallback(
    (paused: boolean, reason?: string, pausedUntil?: string) =>
      runParent((prev, now) => {
        const cleanedReason = paused ? reason?.trim() || "Urlaub" : undefined;
        const cleanedUntil = paused ? pausedUntil?.trim() || undefined : undefined;
        const updatedGoals = (prev.streakGoals ?? []).map((g) => ({
          ...g,
          paused,
          pauseReason: paused ? cleanedReason : undefined,
          pausedAt: paused ? now : undefined,
          pausedUntil: cleanedUntil,
        }));

        const updatedTasks = prev.tasks.map((t) =>
          t.streak?.enabled
            ? {
                ...t,
                streak: {
                  ...t.streak,
                  paused,
                  pauseReason: paused ? cleanedReason : undefined,
                  pausedAt: paused ? now : undefined,
                  pausedUntil: cleanedUntil,
                },
              }
            : t
        );

        return {
          ...prev,
          streakPaused: paused,
          streakPauseReason: cleanedReason,
          streakPausedAt: paused ? now : undefined,
          streakPausedUntil: cleanedUntil,
          streakGoals: updatedGoals,
          tasks: updatedTasks,
          activityLog: appendActivityLog(prev.activityLog, {
            actorId: actor.id,
            actorName: actor.name,
            category: "system",
            message: paused
              ? cleanedUntil
                ? `Streaks pausiert (${cleanedReason}, bis ${cleanedUntil}).`
                : `Streaks pausiert (${cleanedReason}).`
              : "Streak-Pause beendet – Zähler läuft wieder.",
          }),
        } as StateWithStreakPause;
      }),
    [actor, runParent]
  );

  const changeGlobalStreakScheduleMode = useCallback(
    (mode: StreakScheduleMode) =>
      runParent((prev) => {
        const normalized = normalizeScheduleMode(mode);
        const updatedGoals = (prev.streakGoals ?? []).map((g) => ({
          ...g,
          scheduleMode: normalized,
        }));

        const updatedTasks = prev.tasks.map((t) =>
          t.streak?.enabled
            ? {
                ...t,
                streak: {
                  ...t.streak,
                  scheduleMode: normalized,
                },
              }
            : t
        );

        return {
          ...prev,
          streakScheduleMode: normalized,
          streakGoals: updatedGoals,
          tasks: updatedTasks,
          activityLog: appendActivityLog(prev.activityLog, {
            actorId: actor.id,
            actorName: actor.name,
            category: "system",
            message:
              normalized === "weekdays"
                ? "Streak-Rhythmus auf Montag–Freitag (Wochenende frei) umgestellt."
                : "Streak-Rhythmus auf Täglich (Mo–So) umgestellt.",
          }),
        };
      }),
    [actor, runParent]
  );

  const deleteStreakGoal = useCallback(
    (goalId: string) =>
      runParent((prev, now) => applyDeleteStreakGoal(prev, actor, goalId, now)),
    [actor, runParent]
  );

  const claimStreakGoalBonus = useCallback(
    (goalId: string) =>
      runForChildOrParent((prev, now) =>
        applyClaimStreakGoalBonus(prev, actor, goalId, now, {
          resetCycle: true,
        })
      ),
    [actor, runForChildOrParent]
  );

  const claimStreakMilestoneBonus = useCallback(
    (goalId: string, milestoneDays: number) =>
      runForChildOrParent((prev, now) =>
        applyClaimStreakMilestoneBonus(prev, actor, goalId, milestoneDays, now)
      ),
    [actor, runForChildOrParent]
  );

  const skipTaskToday = useCallback(
    (taskId: string) => {
      const now = new Date().toISOString();
      const snapshot = latestStateRef.current;
      const nextPreview = applySkipTaskToday(snapshot, actor, taskId, now);
      const dailyPayload =
        nextPreview !== snapshot
          ? collectDailyCompletedPayload(snapshot, nextPreview, childMember)
          : null;

      void (async () => {
        await commitState((prev) =>
          applySkipTaskToday(prev, actor, taskId, now)
        );
        if (dailyPayload) {
          await notifyPush(dailyPayload, accessToken);
        }
      })();
    },
    [accessToken, actor, childMember, commitState]
  );

  const unskipTaskToday = useCallback(
    (taskId: string) => {
      const now = new Date().toISOString();
      void commitState((prev) => applyUnskipTaskToday(prev, actor, taskId, now));
    },
    [actor, commitState]
  );

  const markCompleted = useCallback(
    (taskId: string) => {
      const now = new Date().toISOString();
      const snapshot = latestStateRef.current;
      const nextPreview = applyMarkTaskCompleted(snapshot, actor, taskId, now);
      const taskTitle = snapshot.tasks.find((t) => t.id === taskId)?.title;
      const dailyPayload =
        nextPreview !== snapshot
          ? collectDailyCompletedPayload(snapshot, nextPreview, childMember)
          : null;

      void (async () => {
        await commitState((prev) =>
          applyMarkTaskCompleted(prev, actor, taskId, now)
        );
        if (nextPreview !== snapshot && taskTitle) {
          await notifyPush(
            {
              event: "task_completed",
              actorName: activeUser.name,
              taskTitle,
            },
            accessToken
          );
          if (dailyPayload) {
            await notifyPush(dailyPayload, accessToken);
          }
        }
      })();
    },
    [accessToken, activeUser.name, actor, childMember, commitState]
  );

  const approveTask = useCallback(
    (taskId: string) => {
      if (!isParent) return;
      const now = new Date().toISOString();
      const snapshot = latestStateRef.current;
      const nextPreview = applyApproveTask(snapshot, actor, taskId, now);
      const dailyPayload =
        nextPreview !== snapshot
          ? collectDailyCompletedPayload(snapshot, nextPreview, childMember)
          : null;

      void (async () => {
        await commitState((prev) => applyApproveTask(prev, actor, taskId, now));
        if (dailyPayload) {
          await notifyPush(dailyPayload, accessToken);
        }
      })();
    },
    [accessToken, actor, childMember, commitState, isParent]
  );

  const reopenTask = useCallback(
    (taskId: string) =>
      runParent((prev, now) => applyReopenTask(prev, actor, taskId, now)),
    [actor, runParent]
  );

  const createTask = useCallback(
    (
      input: CreateTaskInput & {
        recurrence?: TaskRecurrence;
        streak?: TaskStreakConfig;
      }
    ) => {
      if (!isParent) return;
      const now = new Date().toISOString();
      const parentAssignee = isParentAssigneeId(input.assigneeId, members);
      const sanitizedInput: CreateTaskInput & {
        recurrence?: TaskRecurrence;
        streak?: TaskStreakConfig;
      } = parentAssignee
        ? {
            ...input,
            rewardType: "screen_time_min",
            screenTimeMin: 0,
            moneyEur: 0,
            streak: undefined,
          }
        : input;

      void (async () => {
        await commitState((prev) =>
          applyCreateTask(prev, actor, sanitizedInput, resolveTemplateArea, now)
        );
        if (input.assigneeId !== "any") {
          await notifyPush(
            {
              event: "task_assigned",
              assigneeId: input.assigneeId,
              taskTitle: input.title,
              assignedBy: activeUser.name,
            },
            accessToken
          );
        }
      })();
    },
    [
      accessToken,
      activeUser.name,
      actor,
      commitState,
      isParent,
      members,
      resolveTemplateArea,
    ]
  );

  const applyTemplate = useCallback(
    (
      template: ChoreTemplate & {
        dueDate?: string;
        recurrence?: TaskRecurrence;
      },
      dueDateOverride?: string
    ) => {
      if (!isParent) return;

      const parentAssignee = isParentAssigneeId(template.assigneeId, members);
      const targetDays = Math.max(1, Number(template.streak?.targetDays) || 7);
      const streakConfig: TaskStreakConfig | undefined =
        !parentAssignee && template.streak
          ? {
              enabled: Boolean(template.streak.enabled),
              count: Number(template.streak.count) || 0,
              targetDays,
              lastApprovedDate: template.streak.lastApprovedDate,
              scheduleMode: template.streak.scheduleMode,
              paused: template.streak.paused,
              pauseReason: template.streak.pauseReason,
              pausedAt: template.streak.pausedAt,
            }
          : undefined;

      const resolvedDueDate =
        template.cadence === "once"
          ? (dueDateOverride ?? template.dueDate)?.trim() || undefined
          : undefined;

      const resolvedRecurrence =
        template.cadence === "custom" ? template.recurrence : undefined;

      const now = new Date().toISOString();
      const shouldCreateGoal =
        !parentAssignee &&
        Boolean(template.streak?.enabled) &&
        Boolean(childMember) &&
        template.assigneeId === childMember?.id;

      void (async () => {
        await commitState((prev) => {
          const nextAfterTask = applyCreateTask(
            prev,
            actor,
            {
              title: template.title,
              description: template.description,
              cadence: template.cadence,
              ...(resolvedRecurrence ? { recurrence: resolvedRecurrence } : {}),
              dueDate: resolvedDueDate,
              assigneeId: template.assigneeId,
              rewardType: parentAssignee ? "screen_time_min" : template.rewardType,
              screenTimeMin: parentAssignee ? 0 : template.screenTimeMin,
              moneyEur: parentAssignee ? 0 : template.moneyEur,
              saveAsTemplate: false,
              streak: streakConfig,
            },
            resolveTemplateArea,
            now
          );

          if (!shouldCreateGoal || !childMember) {
            return nextAfterTask;
          }

          const createdTask = nextAfterTask.tasks.find(
            (t) =>
              t.title === template.title.trim() &&
              t.updatedAt === now &&
              !prev.tasks.some((p) => p.id === t.id)
          );

          const existingGoals = nextAfterTask.streakGoals ?? [];
          const normalizedTitle = template.title.trim().toLowerCase();
          const alreadyExists = existingGoals.some(
            (g) => g.title.trim().toLowerCase() === normalizedTitle
          );

          if (alreadyExists) {
            return nextAfterTask;
          }

          const goalRewardType: StreakRewardType =
            template.rewardType === "money_eur" ? "money_eur" : "screen_time_min";
          const goalRewardAmount =
            goalRewardType === "money_eur"
              ? Math.max(0.5, Number(template.moneyEur) || 0.5)
              : Math.max(5, Number(template.screenTimeMin) || 15);

          const goalPayload: StreakGoalInput = {
            title: template.title,
            targetDays,
            ...(createdTask ? { taskId: createdTask.id } : {}),
            rewardType: goalRewardType,
            rewardAmount: goalRewardAmount,
            active: true,
            milestones: [7, 14, 30],
            claimedMilestones: [],
            scheduleMode:
              streakConfig?.scheduleMode ?? prev.streakScheduleMode ?? "daily",
            paused: streakConfig?.paused ?? prev.streakPaused ?? false,
            pauseReason: streakConfig?.pauseReason ?? prev.streakPauseReason,
          };

          return applySaveStreakGoal(nextAfterTask, actor, goalPayload, now);
        });

        if (template.assigneeId !== "any") {
          await notifyPush(
            {
              event: "task_assigned",
              assigneeId: template.assigneeId,
              taskTitle: template.title,
              assignedBy: activeUser.name,
            },
            accessToken
          );
        }
      })();
    },
    [
      accessToken,
      activeUser.name,
      actor,
      childMember,
      commitState,
      isParent,
      members,
      resolveTemplateArea,
    ]
  );

  const saveCustomTemplate = useCallback(
    (template: ChoreTemplate) =>
      runParent((prev, now) =>
        applySaveCustomTemplate(prev, actor, template, now)
      ),
    [actor, runParent]
  );

  const deleteCustomTemplate = useCallback(
    (templateId: string) =>
      runParent((prev, now) =>
        applyDeleteCustomTemplate(prev, actor, templateId, now)
      ),
    [actor, runParent]
  );

  const deleteCatalogTemplate = useCallback(
    (templateId: string) =>
      runParent((prev, now) =>
        applyDeleteCatalogTemplate(prev, actor, templateId, now)
      ),
    [actor, runParent]
  );

  const hideTemplate = useCallback(
    (templateId: string) =>
      runParent((prev, now) => applyHideTemplate(prev, actor, templateId, now)),
    [actor, runParent]
  );

  const updateTask = useCallback(
    (
      taskId: string,
      patch: {
        title: string;
        description: string;
        cadence: Cadence;
        recurrence?: TaskRecurrence;
        dueDate?: string;
        assigneeId: string;
        rewardType: RewardType;
        screenTimeMin: number;
        moneyEur: number;
        streak?: TaskStreakConfig;
      }
    ) => {
      if (!isParent) return;
      const now = new Date().toISOString();
      const snapshot = latestStateRef.current;
      const existingTask = snapshot.tasks.find((t) => t.id === taskId);
      const shouldNotifyAssignee =
        patch.assigneeId !== "any" &&
        existingTask?.assigneeId !== patch.assigneeId;
      const parentAssignee = isParentAssigneeId(patch.assigneeId, members);
      const normalizedRecurrence =
        patch.cadence === "custom" ? patch.recurrence : undefined;
      const sanitizedPatch = parentAssignee
        ? {
            ...patch,
            recurrence: normalizedRecurrence,
            rewardType: "screen_time_min" as RewardType,
            screenTimeMin: 0,
            moneyEur: 0,
            streak: undefined,
          }
        : {
            ...patch,
            recurrence: normalizedRecurrence,
          };

      void (async () => {
        await commitState((prev) =>
          applyUpdateTask(prev, actor, taskId, sanitizedPatch, now)
        );
        if (shouldNotifyAssignee) {
          await notifyPush(
            {
              event: "task_assigned",
              assigneeId: patch.assigneeId,
              taskTitle: patch.title,
              assignedBy: activeUser.name,
            },
            accessToken
          );
        }
      })();

      onCloseEditModal();
    },
    [
      accessToken,
      activeUser.name,
      actor,
      commitState,
      isParent,
      members,
      onCloseEditModal,
    ]
  );

  const deleteTask = useCallback(
    (taskId: string) => {
      runParent((prev, now) => applyDeleteTask(prev, actor, taskId, now));
      onCloseEditModal();
    },
    [actor, onCloseEditModal, runParent]
  );

  const runManualReset = useCallback(
    () => runParent((prev) => applyManualReset(prev, actor, onResetNotice)),
    [actor, onResetNotice, runParent]
  );

  const requestScreenTime = useCallback(
    (minutes: number) => {
      if (!childMember) return;
      const now = new Date().toISOString();
      const snapshot = latestStateRef.current;
      const currentChild =
        snapshot.members.find((m) => m.id === childMember.id) ?? childMember;
      const nextPreview = applyRequestScreenTime(
        snapshot,
        currentChild,
        minutes,
        now
      );

      void (async () => {
        await commitState((prev) => {
          const liveChild =
            prev.members.find((m) => m.id === childMember.id) ?? childMember;
          return applyRequestScreenTime(prev, liveChild, minutes, now);
        });
        if (nextPreview !== snapshot) {
          await notifyPush(
            {
              event: "reward_requested",
              actorName: childMember.name,
              label: `${minutes} Min. Handy-Spielzeit`,
            },
            accessToken
          );
        }
      })();
    },
    [accessToken, childMember, commitState]
  );

  const requestReward = useCallback(
    (item: RewardCatalogItem) => {
      if (!childMember) return;
      const now = new Date().toISOString();
      const snapshot = latestStateRef.current;
      const currentChild =
        snapshot.members.find((m) => m.id === childMember.id) ?? childMember;
      const nextPreview = applyRequestReward(
        snapshot,
        currentChild,
        item,
        now
      );

      void (async () => {
        await commitState((prev) => {
          const liveChild =
            prev.members.find((m) => m.id === childMember.id) ?? childMember;
          return applyRequestReward(prev, liveChild, item, now);
        });
        if (nextPreview !== snapshot) {
          await notifyPush(
            {
              event: "reward_requested",
              actorName: childMember.name,
              label: item.label,
            },
            accessToken
          );
        }
      })();
    },
    [accessToken, childMember, commitState]
  );

  const fulfillRedemption = useCallback(
    (id: string) =>
      runParent((prev, now) => applyFulfillRedemption(prev, actor, id, now)),
    [actor, runParent]
  );

  const rejectRedemption = useCallback(
    (id: string, reason: string) =>
      runParent((prev, now) =>
        applyRejectRedemption(prev, actor, id, reason, now)
      ),
    [actor, runParent]
  );

  const revertFulfilledRedemption = useCallback(
    (id: string) =>
      runParent((prev, now) =>
        applyRevertFulfilledRedemption(prev, actor, id, now)
      ),
    [actor, runParent]
  );

  const deleteRedemption = useCallback(
    (id: string) =>
      runParent((prev, now) => applyDeleteRedemption(prev, actor, id, now)),
    [actor, runParent]
  );

  const resetDemo = useCallback(
    () => runParent((prev) => applyResetDemo(prev, actor)),
    [actor, runParent]
  );

  return {
    saveCustomRewardItem,
    deleteCustomRewardItem,
    hideDefaultRewardItem,
    saveWishGoal,
    setActiveWishGoal,
    deleteWishGoal,
    saveStreakGoal,
    toggleGlobalStreakPause,
    changeGlobalStreakScheduleMode,
    deleteStreakGoal,
    claimStreakGoalBonus,
    claimStreakMilestoneBonus,
    skipTaskToday,
    unskipTaskToday,
    markCompleted,
    approveTask,
    reopenTask,
    createTask,
    applyTemplate,
    saveCustomTemplate,
    deleteCustomTemplate,
    deleteCatalogTemplate,
    hideTemplate,
    updateTask,
    deleteTask,
    runManualReset,
    requestScreenTime,
    requestReward,
    fulfillRedemption,
    rejectRedemption,
    revertFulfilledRedemption,
    deleteRedemption,
    resetDemo,
  };
}