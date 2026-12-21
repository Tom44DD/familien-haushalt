import type { RewardCatalogItem } from "@/data/rewardCatalog";
import { INITIAL_HOUSEHOLD_STATE } from "@/data/seed";
import { appendActivityLog } from "@/lib/activityLog";
import { sanitizeWishGoals } from "@/lib/householdFormat";
import type { HouseholdState, StreakGoal, WishGoal } from "@/types/household";
import type { ActionActor } from "./redemptionActions";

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
  goal: Omit<StreakGoal, "id"> & { id?: string },
  now: string
): HouseholdState {
  const existing = prev.streakGoals ?? [];
  const goalId = goal.id ?? `sg-${Date.now()}`;
  const targetDays = Math.max(1, Math.round(goal.targetDays));
  const rewardAmount =
    goal.rewardType === "money_eur"
      ? Math.max(0.5, Number(Number(goal.rewardAmount).toFixed(2)))
      : Math.max(1, Math.round(goal.rewardAmount));
  const prevGoal = existing.find((g) => g.id === goalId);

  const nextGoal: StreakGoal = {
    id: goalId,
    title: goal.title.trim(),
    targetDays,
    taskId: goal.taskId || undefined,
    rewardType: goal.rewardType,
    rewardAmount,
    active: goal.active ?? true,
    claimedAt:
      prevGoal &&
      prevGoal.targetDays === targetDays &&
      prevGoal.taskId === goal.taskId
        ? prevGoal.claimedAt
        : goal.claimedAt,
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
  now: string
): HouseholdState {
  const goal = (prev.streakGoals ?? []).find((g) => g.id === goalId);
  if (!goal || goal.claimedAt) return prev;

  const child = prev.members.find((m) => m.role === "child");
  if (!child) return prev;

  const linkedTask = goal.taskId
    ? prev.tasks.find((t) => t.id === goal.taskId)
    : undefined;
  const currentCount = linkedTask?.streak?.enabled
    ? linkedTask.streak.count
    : child.streakDays;

  if (currentCount < goal.targetDays) return prev;

  return {
    ...prev,
    members: prev.members.map((m) => {
      if (m.id !== child.id) return m;
      return goal.rewardType === "money_eur"
        ? {
            ...m,
            moneyBalanceEur: Number(
              (m.moneyBalanceEur + goal.rewardAmount).toFixed(2)
            ),
          }
        : {
            ...m,
            screenTimeBalanceMin:
              m.screenTimeBalanceMin + Math.round(goal.rewardAmount),
          };
    }),
    streakGoals: (prev.streakGoals ?? []).map((g) =>
      g.id === goalId ? { ...g, claimedAt: now } : g
    ),
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "reward",
      message: `Streak-Bonus für „${goal.title}“ an ${child.name} ausgezahlt.`,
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