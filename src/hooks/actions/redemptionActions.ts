import type { RewardCatalogItem } from "@/data/rewardCatalog";
import { appendActivityLog } from "@/lib/activityLog";
import type { FamilyMember, HouseholdState } from "@/types/household";

export type ActionActor = { id: string; name: string };

function adjustMemberBalance(
  members: FamilyMember[],
  memberId: string,
  type: "screen_time_min" | "money_eur",
  delta: number
): FamilyMember[] {
  return members.map((m) => {
    if (m.id !== memberId) return m;
    return type === "screen_time_min"
      ? { ...m, screenTimeBalanceMin: m.screenTimeBalanceMin + delta }
      : { ...m, moneyBalanceEur: Number((m.moneyBalanceEur + delta).toFixed(2)) };
  });
}

export function applyRequestScreenTime(
  prev: HouseholdState,
  child: FamilyMember,
  minutes: number,
  now: string
): HouseholdState {
  if (child.screenTimeBalanceMin < minutes) return prev;
  return {
    ...prev,
    members: adjustMemberBalance(prev.members, child.id, "screen_time_min", -minutes),
    redemptions: [
      {
        id: `r-${Date.now()}`,
        memberId: child.id,
        label: `${minutes} Min. Handy-Spielzeit`,
        type: "screen_time_min",
        amount: minutes,
        status: "requested",
        createdAt: now,
      },
      ...prev.redemptions,
    ],
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: child.id,
      actorName: child.name,
      category: "reward",
      message: `${minutes} Min. Handy-Spielzeit angefragt.`,
      timestamp: now,
    }),
  };
}

export function applyRequestReward(
  prev: HouseholdState,
  child: FamilyMember,
  item: RewardCatalogItem,
  now: string
): HouseholdState {
  const canAfford =
    item.type === "screen_time_min"
      ? child.screenTimeBalanceMin >= item.amount
      : child.moneyBalanceEur >= item.amount;
  if (!canAfford) return prev;

  return {
    ...prev,
    members: adjustMemberBalance(prev.members, child.id, item.type, -item.amount),
    redemptions: [
      {
        id: `r-${Date.now()}`,
        memberId: child.id,
        label: item.label,
        type: item.type,
        amount: item.amount,
        status: "requested",
        createdAt: now,
      },
      ...prev.redemptions,
    ],
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: child.id,
      actorName: child.name,
      category: "reward",
      message: `Wunsch „${item.label}“ angefragt.`,
      timestamp: now,
    }),
  };
}

export function applyFulfillRedemption(
  prev: HouseholdState,
  actor: ActionActor,
  id: string,
  now: string
): HouseholdState {
  const target = prev.redemptions.find((r) => r.id === id);
  if (!target) return prev;
  return {
    ...prev,
    redemptions: prev.redemptions.map((r) =>
      r.id === id ? { ...r, status: "fulfilled" } : r
    ),
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "reward",
      message: `Einlösung „${target.label}“ ausgezahlt.`,
      timestamp: now,
    }),
  };
}

export function applyRejectRedemption(
  prev: HouseholdState,
  actor: ActionActor,
  id: string,
  reason: string,
  now: string
): HouseholdState {
  const target = prev.redemptions.find((r) => r.id === id);
  if (!target || target.status !== "requested") return prev;
  return {
    ...prev,
    members: adjustMemberBalance(prev.members, target.memberId, target.type, target.amount),
    redemptions: prev.redemptions.map((r) =>
      r.id === id ? { ...r, status: "rejected", rejectionReason: reason } : r
    ),
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "reward",
      message: `Einlösung „${target.label}“ abgelehnt (${reason}).`,
      timestamp: now,
    }),
  };
}

export function applyRevertFulfilledRedemption(
  prev: HouseholdState,
  actor: ActionActor,
  id: string,
  now: string
): HouseholdState {
  const target = prev.redemptions.find((r) => r.id === id);
  if (!target || target.status !== "fulfilled") return prev;
  return {
    ...prev,
    members: adjustMemberBalance(prev.members, target.memberId, target.type, target.amount),
    redemptions: prev.redemptions.map((r) =>
      r.id === id ? { ...r, status: "requested", rejectionReason: undefined } : r
    ),
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "reward",
      message: `Auszahlung „${target.label}“ rückgängig gemacht (Guthaben erstattet).`,
      timestamp: now,
    }),
  };
}

export function applyDeleteRedemption(
  prev: HouseholdState,
  actor: ActionActor,
  id: string,
  now: string
): HouseholdState {
  const target = prev.redemptions.find((r) => r.id === id);
  if (!target) return prev;
  const refundPending = target.status === "requested";
  return {
    ...prev,
    members: refundPending
      ? adjustMemberBalance(prev.members, target.memberId, target.type, target.amount)
      : prev.members,
    redemptions: prev.redemptions.filter((r) => r.id !== id),
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "reward",
      message: refundPending
        ? `Einlösung „${target.label}“ gelöscht und Guthaben erstattet.`
        : `Einlösung „${target.label}“ gelöscht.`,
      timestamp: now,
    }),
  };
}