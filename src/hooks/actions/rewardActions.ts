import type { RewardCatalogItem } from "@/data/rewardCatalog";
import { INITIAL_HOUSEHOLD_STATE } from "@/data/seed";
import { appendActivityLog } from "@/lib/activityLog";
import { sanitizeWishGoals } from "@/lib/householdFormat";
import type {
  HouseholdState,
  StreakGoal,
  StreakScheduleMode,
  WishGoal,
} from "@/types/household";
import type { ActionActor } from "./redemptionActions";

export type MilestoneRewardType = "screen_time_min" | "money_eur";

export interface StreakMilestoneReward {
  rewardType: MilestoneRewardType;
  rewardAmount: number;
}

export type StreakGoalWithMilestones = StreakGoal & {
  currentCount?: number;
  streakDays?: number;
  milestones?: number[];
  claimedMilestones?: number[];
  milestoneRewards?: Record<number, StreakMilestoneReward>;
  scheduleMode?: StreakScheduleMode;
  paused?: boolean;
  pauseReason?: string;
  pausedAt?: string;
  pausedUntil?: string;
};

export function normalizeMilestoneReward(
  input: Partial<StreakMilestoneReward> | undefined,
  fallbackType: MilestoneRewardType,
  fallbackAmount: number
): StreakMilestoneReward {
  const rewardType: MilestoneRewardType =
    input?.rewardType === "money_eur" ? "money_eur" : fallbackType;
  const rawAmount = Number(input?.rewardAmount);
  const rewardAmount =
    Number.isFinite(rawAmount) && rawAmount > 0
      ? rewardType === "money_eur"
        ? Number(rawAmount.toFixed(2))
        : Math.round(rawAmount)
      : fallbackAmount;

  return { rewardType, rewardAmount };
}

export function applySaveCustomRewardItem(
  prev: HouseholdState,
  actor: ActionActor,
  item: RewardCatalogItem,
  now: string
): HouseholdState {
  const existing = prev.customRewardCatalog ?? [];
  const exists = existing.some((entry) => entry.id === item.id);
  const nextCatalog = exists
    ? existing.map((entry) => (entry.id === item.id ? item : entry))
    : [item, ...existing];
  const nextHidden = (prev.hiddenDefaultRewardIds ?? []).filter(
    (id) => id !== item.id
  );

  return {
    ...prev,
    customRewardCatalog: nextCatalog,
    hiddenDefaultRewardIds: nextHidden,
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "reward",
      message: exists
        ? `Wunschkatalog-Eintrag „${item.label}“ aktualisiert.`
        : `Wunschkatalog-Eintrag „${item.label}“ gespeichert.`,
      timestamp: now,
    }),
  };
}

export function applyDeleteCustomRewardItem(
  prev: HouseholdState,
  actor: ActionActor,
  itemId: string,
  now: string
): HouseholdState {
  const target = (prev.customRewardCatalog ?? []).find(
    (entry) => entry.id === itemId
  );

  return {
    ...prev,
    customRewardCatalog: (prev.customRewardCatalog ?? []).filter(
      (entry) => entry.id !== itemId
    ),
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "reward",
      message: `Wunschkatalog-Eintrag „${target?.label ?? itemId}“ gelöscht.`,
      timestamp: now,
    }),
  };
}

export function applyHideDefaultRewardItem(
  prev: HouseholdState,
  actor: ActionActor,
  itemId: string,
  now: string
): HouseholdState {
  const existing = prev.hiddenDefaultRewardIds ?? [];
  if (existing.includes(itemId)) return prev;

  return {
    ...prev,
    hiddenDefaultRewardIds: [...existing, itemId],
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "reward",
      message: `Standard-Wunschkatalog-Eintrag „${itemId}“ ausgeblendet.`,
      timestamp: now,
    }),
  };
}

export function applySaveWishGoal(
  prev: HouseholdState,
  actor: ActionActor,
  goal: Omit<WishGoal, "updatedAt">,
  setAsActive: boolean,
  now: string
): HouseholdState {
  const nextGoal: WishGoal = { ...goal, updatedAt: now };
  const currentList = sanitizeWishGoals(prev.wishGoals, prev.wishGoal);
  const exists = currentList.some((g) => g.id === nextGoal.id);
  let nextList = exists
    ? currentList.map((g) => (g.id === nextGoal.id ? nextGoal : g))
    : [nextGoal, ...currentList];

  if (setAsActive || !nextList.some((g) => g.active)) {
    nextList = nextList.map((g) => ({ ...g, active: g.id === nextGoal.id }));
  }

  return {
    ...prev,
    wishGoals: nextList,
    wishGoal: nextList.find((g) => g.active) ?? nextList[0] ?? null,
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "reward",
      message: exists
        ? `Wunschziel „${nextGoal.title}“ aktualisiert.`
        : `Wunschziel „${nextGoal.title}“ (${nextGoal.targetAmount} ${
            nextGoal.type === "money_eur" ? "€" : "Min."
          }) hinzugefügt.`,
      timestamp: now,
    }),
  };
}

export function applySetActiveWishGoal(
  prev: HouseholdState,
  actor: ActionActor,
  goalId: string,
  now: string
): HouseholdState {
  const currentList = sanitizeWishGoals(prev.wishGoals, prev.wishGoal);
  const nextList = currentList.map((g) => ({ ...g, active: g.id === goalId }));
  const target = nextList.find((g) => g.id === goalId);

  return {
    ...prev,
    wishGoals: nextList,
    wishGoal: target ?? null,
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "reward",
      message: `Aktives Wunschziel auf „${target?.title ?? goalId}“ gewechselt.`,
      timestamp: now,
    }),
  };
}

export function applyDeleteWishGoal(
  prev: HouseholdState,
  actor: ActionActor,
  goalId: string,
  now: string
): HouseholdState {
  const currentList = sanitizeWishGoals(prev.wishGoals, prev.wishGoal);
  const target = currentList.find((g) => g.id === goalId);
  let nextList = currentList.filter((g) => g.id !== goalId);
  if (nextList.length > 0 && !nextList.some((g) => g.active)) {
    nextList = nextList.map((g, idx) => ({ ...g, active: idx === 0 }));
  }

  return {
    ...prev,
    wishGoals: nextList,
    wishGoal: nextList.find((g) => g.active) ?? null,
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "reward",
      message: `Wunschziel „${target?.title ?? goalId}“ gelöscht.`,
      timestamp: now,
    }),
  };
}

export function applySaveStreakGoal(
  prev: HouseholdState,
  actor: ActionActor,
  goal: Omit<StreakGoal, "id"> & {
    id?: string;
    currentCount?: number;
    streakDays?: number;
    milestones?: number[];
    claimedMilestones?: number[];
    milestoneRewards?: Record<number, StreakMilestoneReward>;
    scheduleMode?: StreakScheduleMode;
    paused?: boolean;
    pauseReason?: string;
    pausedAt?: string;
    pausedUntil?: string;
  },
  now: string
): HouseholdState {
  const existing = (prev.streakGoals ?? []) as StreakGoalWithMilestones[];
  const goalId = goal.id ?? `sg-${Date.now()}`;
  const targetDays = Math.max(1, Math.round(goal.targetDays));
  const baseType: MilestoneRewardType =
    goal.rewardType === "money_eur" ? "money_eur" : "screen_time_min";
  const rewardAmount =
    baseType === "money_eur"
      ? Math.max(0.5, Number(Number(goal.rewardAmount).toFixed(2)))
      : Math.max(1, Math.round(goal.rewardAmount));
  const prevGoal = existing.find((g) => g.id === goalId);

  const normalizedMilestones = Array.from(
    new Set(
      (goal.milestones ?? prevGoal?.milestones ?? [])
        .map((d) => Math.max(1, Math.round(d)))
        .sort((a, b) => a - b)
    )
  );

  const mergedRewards: Record<number, StreakMilestoneReward> = {};
  for (const days of normalizedMilestones) {
    const factor = days >= 30 ? 3 : days >= 14 ? 2 : 1;
    const fallbackAmount =
      baseType === "money_eur"
        ? Number((rewardAmount * factor).toFixed(2))
        : Math.round(rewardAmount * factor);
    const candidate =
      goal.milestoneRewards?.[days] ?? prevGoal?.milestoneRewards?.[days];
    mergedRewards[days] = normalizeMilestoneReward(
      candidate,
      baseType,
      fallbackAmount
    );
  }

  const isPaused = Boolean(goal.paused);
  const cleanedUntil = isPaused
    ? goal.pausedUntil?.trim() || undefined
    : undefined;

  const preservedCount =
    typeof goal.currentCount === "number"
      ? Math.max(0, Math.round(goal.currentCount))
      : typeof goal.streakDays === "number"
        ? Math.max(0, Math.round(goal.streakDays))
        : prevGoal?.currentCount ?? prevGoal?.streakDays;

  const nextGoal: StreakGoalWithMilestones = {
    id: goalId,
    title: goal.title.trim(),
    targetDays,
    taskId: goal.taskId || undefined,
    ...(typeof preservedCount === "number"
      ? { currentCount: preservedCount, streakDays: preservedCount }
      : {}),
    rewardType: baseType,
    rewardAmount,
    active: goal.active ?? true,
    claimedAt:
      prevGoal &&
      prevGoal.targetDays === targetDays &&
      prevGoal.taskId === goal.taskId
        ? prevGoal.claimedAt
        : goal.claimedAt,
    milestones: normalizedMilestones.length > 0 ? normalizedMilestones : undefined,
    claimedMilestones:
      prevGoal &&
      prevGoal.targetDays === targetDays &&
      prevGoal.taskId === goal.taskId
        ? (goal.claimedMilestones ?? prevGoal.claimedMilestones ?? [])
        : (goal.claimedMilestones ?? []),
    milestoneRewards:
      normalizedMilestones.length > 0 ? mergedRewards : undefined,
    scheduleMode: goal.scheduleMode ?? prevGoal?.scheduleMode,
    paused: isPaused,
    pauseReason: isPaused
      ? goal.pauseReason?.trim() || prevGoal?.pauseReason || "Pausiert"
      : undefined,
    pausedAt: isPaused ? goal.pausedAt ?? prevGoal?.pausedAt ?? now : undefined,
    pausedUntil: cleanedUntil,
  };

  const exists = existing.some((g) => g.id === goalId);
  const nextGoals = exists
    ? existing.map((g) => (g.id === goalId ? nextGoal : g))
    : [nextGoal, ...existing];

  return {
    ...prev,
    streakGoals: nextGoals,
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "reward",
      message: exists
        ? `Streak-Ziel „${nextGoal.title}“ aktualisiert.`
        : `Streak-Ziel „${nextGoal.title}“ (${nextGoal.targetDays} Tage) angelegt.`,
      timestamp: now,
    }),
  };
}

export function applyDeleteStreakGoal(
  prev: HouseholdState,
  actor: ActionActor,
  goalId: string,
  now: string
): HouseholdState {
  const target = (prev.streakGoals ?? []).find((g) => g.id === goalId);

  return {
    ...prev,
    streakGoals: (prev.streakGoals ?? []).filter((g) => g.id !== goalId),
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "reward",
      message: `Streak-Ziel „${target?.title ?? goalId}“ gelöscht.`,
      timestamp: now,
    }),
  };
}

export function applyClaimStreakGoalBonus(
  prev: HouseholdState,
  actor: ActionActor,
  goalId: string,
  now: string,
  options?: { resetCycle?: boolean }
): HouseholdState {
  const goal = (prev.streakGoals ?? []).find(
    (g) => g.id === goalId
  ) as StreakGoalWithMilestones | undefined;
  if (!goal || goal.claimedAt) return prev;

  const child = prev.members.find((m) => m.role === "child");
  if (!child) return prev;

  const linkedTask = goal.taskId
    ? prev.tasks.find((t) => t.id === goal.taskId)
    : undefined;
  const currentCount = linkedTask?.streak?.enabled
    ? linkedTask.streak.count
    : (goal.currentCount ?? goal.streakDays ?? child.streakDays);

  if (currentCount < goal.targetDays) return prev;

  const resetCycle = options?.resetCycle ?? true;

  return {
    ...prev,
    members: prev.members.map((m) => {
      if (m.id !== child.id) return m;
      const balanceUpdate =
        goal.rewardType === "money_eur"
          ? {
              moneyBalanceEur: Number(
                (m.moneyBalanceEur + goal.rewardAmount).toFixed(2)
              ),
            }
          : {
              screenTimeBalanceMin:
                m.screenTimeBalanceMin + Math.round(goal.rewardAmount),
            };
      return {
        ...m,
        ...balanceUpdate,
        streakDays:
          resetCycle && !linkedTask?.streak?.enabled ? 0 : m.streakDays,
      };
    }),
    tasks:
      resetCycle && linkedTask?.streak?.enabled
        ? prev.tasks.map((t) =>
            t.id === linkedTask.id && t.streak
              ? { ...t, streak: { ...t.streak, count: 0 } }
              : t
          )
        : prev.tasks,
    streakGoals: (prev.streakGoals ?? []).map((g) =>
      g.id === goalId
        ? ({
            ...g,
            currentCount: resetCycle ? 0 : (g as StreakGoalWithMilestones).currentCount,
            streakDays: resetCycle ? 0 : (g as StreakGoalWithMilestones).streakDays,
            claimedAt: resetCycle ? undefined : now,
            claimedMilestones: resetCycle
              ? []
              : (g as StreakGoalWithMilestones).claimedMilestones,
          } as StreakGoal)
        : g
    ),
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "reward",
      message: resetCycle
        ? `Streak-Bonus für „${goal.title}“ an ${child.name} ausgezahlt – neuer Zyklus gestartet.`
        : `Streak-Bonus für „${goal.title}“ an ${child.name} ausgezahlt.`,
      timestamp: now,
    }),
  };
}

export function applyClaimStreakMilestoneBonus(
  prev: HouseholdState,
  actor: ActionActor,
  goalId: string,
  milestoneDays: number,
  now: string
): HouseholdState {
  const goals = (prev.streakGoals ?? []) as StreakGoalWithMilestones[];
  const goal = goals.find((g) => g.id === goalId);
  if (!goal) return prev;

  const milestones = Array.from(
    new Set([...(goal.milestones ?? [7, 14, 30]), goal.targetDays])
  ).sort((a, b) => a - b);

  if (!milestones.includes(milestoneDays)) return prev;

  const claimed = new Set(goal.claimedMilestones ?? []);
  if (claimed.has(milestoneDays)) return prev;

  const child = prev.members.find((m) => m.role === "child");
  if (!child) return prev;

  const linkedTask = goal.taskId
    ? prev.tasks.find((t) => t.id === goal.taskId)
    : undefined;
  const currentCount = linkedTask?.streak?.enabled
    ? linkedTask.streak.count
    : (goal.currentCount ?? goal.streakDays ?? child.streakDays);

  if (currentCount < milestoneDays) return prev;

  const highestMilestone = milestones[milestones.length - 1];
  const cycleComplete = milestoneDays >= highestMilestone;

  const baseType: MilestoneRewardType =
    goal.rewardType === "money_eur" ? "money_eur" : "screen_time_min";
  const factor = milestoneDays >= 30 ? 3 : milestoneDays >= 14 ? 2 : 1;
  const fallbackAmount =
    baseType === "money_eur"
      ? Number((goal.rewardAmount * factor).toFixed(2))
      : Math.round(goal.rewardAmount * factor);

  const reward = normalizeMilestoneReward(
    goal.milestoneRewards?.[milestoneDays],
    baseType,
    fallbackAmount
  );

  return {
    ...prev,
    members: prev.members.map((m) => {
      if (m.id !== child.id) return m;
      const balanceUpdate =
        reward.rewardType === "money_eur"
          ? {
              moneyBalanceEur: Number(
                (m.moneyBalanceEur + reward.rewardAmount).toFixed(2)
              ),
            }
          : {
              screenTimeBalanceMin:
                m.screenTimeBalanceMin + Math.round(reward.rewardAmount),
            };
      return {
        ...m,
        ...balanceUpdate,
        streakDays:
          cycleComplete && !linkedTask?.streak?.enabled ? 0 : m.streakDays,
      };
    }),
    tasks:
      cycleComplete && linkedTask?.streak?.enabled
        ? prev.tasks.map((t) =>
            t.id === linkedTask.id && t.streak
              ? { ...t, streak: { ...t.streak, count: 0 } }
              : t
          )
        : prev.tasks,
    streakGoals: goals.map((g) => {
      if (g.id !== goalId) return g;
      if (cycleComplete) {
        return {
          ...g,
          currentCount: 0,
          streakDays: 0,
          claimedAt: undefined,
          claimedMilestones: [],
        };
      }
      return {
        ...g,
        claimedMilestones: [...claimed, milestoneDays].sort((a, b) => a - b),
      };
    }),
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "reward",
      message: cycleComplete
        ? `${milestoneDays}-Tage-Meilenstein für „${goal.title}“ ausgezahlt – Zyklus neu gestartet.`
        : `${milestoneDays}-Tage-Meilenstein für „${goal.title}“ an ${child.name} ausgezahlt.`,
      timestamp: now,
    }),
  };
}

export function applyResetDemo(
  prev: HouseholdState,
  actor: ActionActor
): HouseholdState {
  void prev;
  return {
    ...INITIAL_HOUSEHOLD_STATE,
    customTemplates: [],
    customRewardCatalog: [],
    hiddenDefaultRewardIds: [],
    wishGoals: [],
    wishGoal: null,
    streakGoals: [],
    members: INITIAL_HOUSEHOLD_STATE.members.map((m) =>
      m.role === "parent"
        ? { ...m, screenTimeBalanceMin: 0, moneyBalanceEur: 0, streakDays: 0 }
        : m
    ),
    activityLog: appendActivityLog([], {
      actorId: actor.id,
      actorName: actor.name,
      category: "system",
      message: "Demo-Daten wurden zurückgesetzt.",
    }),
  };
}