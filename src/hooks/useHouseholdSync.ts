"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { INITIAL_HOUSEHOLD_STATE } from "@/data/seed";
import {
  fetchHouseholdFromSupabase,
  subscribeHouseholdChanges,
  upsertHouseholdToSupabase,
} from "@/lib/householdDb";
import { sanitizeHouseholdState, sanitizeWishGoals } from "@/lib/householdFormat";
import { getSupabaseClient } from "@/lib/supabase";
import {
  ChoreTask,
  FamilyMember,
  HouseholdState,
  StreakGoal,
} from "@/types/household";

const STORAGE_KEY = "familien_haushalt_v2";
const WRITE_SETTLE_MS = 5000;

export type SyncStatus = "local" | "syncing" | "live" | "error";

type StreakGoalExtras = StreakGoal & {
  milestones?: number[];
  claimedMilestones?: number[];
  milestoneRewards?: Record<
    number,
    { rewardType: "screen_time_min" | "money_eur"; rewardAmount: number }
  >;
  paused?: boolean;
  pauseReason?: string;
  pausedAt?: string;
  pausedUntil?: string;
};

type HouseholdStateWithGlobalPause = HouseholdState & {
  streakPaused?: boolean;
  streakPauseReason?: string;
  streakPausedAt?: string;
  streakPausedUntil?: string;
};

function mergeStreakGoalsPreservingExtras(
  incomingGoals: StreakGoal[] | undefined,
  fallbackGoals: StreakGoal[] | undefined,
  preferLocalPause = false
): StreakGoal[] {
  const incoming = (incomingGoals ?? []) as StreakGoalExtras[];
  const fallback = (fallbackGoals ?? []) as StreakGoalExtras[];
  if (incoming.length === 0) return fallback;

  const fallbackById = new Map(fallback.map((g) => [g.id, g]));
  return incoming.map((goal) => {
    const prev = fallbackById.get(goal.id);
    if (!prev) return goal;

    const keepLocalPause =
      preferLocalPause &&
      Boolean(prev.paused) &&
      goal.paused === undefined &&
      goal.pausedUntil === undefined;

    return {
      ...goal,
      milestones: goal.milestones ?? prev.milestones,
      claimedMilestones: goal.claimedMilestones ?? prev.claimedMilestones,
      milestoneRewards: goal.milestoneRewards ?? prev.milestoneRewards,
      paused: keepLocalPause ? prev.paused : goal.paused ?? prev.paused,
      pauseReason: keepLocalPause
        ? prev.pauseReason
        : goal.pauseReason ?? prev.pauseReason,
      pausedAt: keepLocalPause ? prev.pausedAt : goal.pausedAt ?? prev.pausedAt,
      pausedUntil: keepLocalPause
        ? prev.pausedUntil
        : goal.pausedUntil ?? prev.pausedUntil,
    } as StreakGoal;
  });
}

function mergeMembersPreservingBalances(
  incomingMembers: FamilyMember[],
  localMembers: FamilyMember[],
  preferLocalBalances: boolean
): FamilyMember[] {
  const base = incomingMembers.length > 0 ? incomingMembers : localMembers;
  const localById = new Map(localMembers.map((m) => [m.id, m]));

  return base.map((member) => {
    if (member.role === "parent") {
      return {
        ...member,
        screenTimeBalanceMin: 0,
        moneyBalanceEur: 0,
        streakDays: 0,
      };
    }

    const local = localById.get(member.id);
    if (!local) {
      return member;
    }

    if (!preferLocalBalances) {
      return {
        ...member,
        streakDays: Math.max(
          Number(member.streakDays) || 0,
          Number(local.streakDays) || 0
        ),
      };
    }

    return {
      ...member,
      screenTimeBalanceMin: Math.max(
        Number(member.screenTimeBalanceMin) || 0,
        Number(local.screenTimeBalanceMin) || 0
      ),
      moneyBalanceEur: Math.max(
        Number(member.moneyBalanceEur) || 0,
        Number(local.moneyBalanceEur) || 0
      ),
      streakDays: Math.max(
        Number(member.streakDays) || 0,
        Number(local.streakDays) || 0
      ),
    };
  });
}

function mergeTasksPreservingLocalState(
  incomingTasks: ChoreTask[],
  fallbackTasks: ChoreTask[],
  preferLocalState: boolean,
  dirtyTaskIds: Set<string>
): ChoreTask[] {
  if (fallbackTasks.length === 0) {
    return incomingTasks;
  }

  const fallbackById = new Map(fallbackTasks.map((t) => [t.id, t]));
  return incomingTasks.map((task) => {
    const prev = fallbackById.get(task.id);
    if (!prev) return task;

    const isDirty = dirtyTaskIds.has(task.id);
    const prevUpdatedMs = Date.parse(prev.updatedAt ?? "");
    const incomingUpdatedMs = Date.parse(task.updatedAt ?? "");
    const localIsNewer =
      Number.isFinite(prevUpdatedMs) &&
      (!Number.isFinite(incomingUpdatedMs) || prevUpdatedMs > incomingUpdatedMs);

    const keepLocalStatus =
      isDirty || (preferLocalState && localIsNewer);

    const mergedStreak = (() => {
      if (!prev.streak?.enabled) return task.streak;
      if (!task.streak?.enabled) return prev.streak;

      const incomingCount = Number(task.streak.count) || 0;
      const prevCount = Number(prev.streak.count) || 0;
      const incomingDate = task.streak.lastApprovedDate ?? "";
      const prevDate = prev.streak.lastApprovedDate ?? "";

      const localStreakIsNewer = prevDate > incomingDate;
      const shouldKeepLocalStreak =
        isDirty ||
        (preferLocalState && incomingCount < prevCount) ||
        (localStreakIsNewer && incomingCount <= prevCount);

      if (shouldKeepLocalStreak) {
        return {
          ...prev.streak,
          ...task.streak,
          count: Math.max(incomingCount, prevCount),
          lastApprovedDate: prevDate || incomingDate || undefined,
        };
      }
      return task.streak;
    })();

    if (keepLocalStatus) {
      return {
        ...task,
        status: prev.status,
        skippedDate: prev.skippedDate,
        updatedAt: prev.updatedAt,
        streak: mergedStreak,
      };
    }

    return {
      ...task,
      streak: mergedStreak,
    };
  });
}

function mergePreservingExtras(
  incoming: HouseholdState,
  fallback: HouseholdState,
  preferLocalState = false,
  trustIncomingWishGoals = true,
  dirtyTaskIds: Set<string> = new Set()
): HouseholdState {
  const cleaned = sanitizeHouseholdState(incoming) ?? incoming;
  const fallbackGoals = sanitizeWishGoals(fallback.wishGoals, fallback.wishGoal);
  const incomingGoals = sanitizeWishGoals(cleaned.wishGoals, cleaned.wishGoal);

  const resolvedGoals = trustIncomingWishGoals
    ? incomingGoals
    : incomingGoals.length >= fallbackGoals.length
      ? incomingGoals
      : fallbackGoals;

  const mergedMembers = mergeMembersPreservingBalances(
    cleaned.members ?? [],
    fallback.members ?? [],
    preferLocalState
  );

  const mergedTasks = mergeTasksPreservingLocalState(
    cleaned.tasks ?? [],
    fallback.tasks ?? [],
    preferLocalState,
    dirtyTaskIds
  );

  const cleanedPause = cleaned as HouseholdStateWithGlobalPause;
  const fallbackPause = fallback as HouseholdStateWithGlobalPause;
  const keepGlobalPause =
    preferLocalState &&
    Boolean(fallbackPause.streakPaused) &&
    cleanedPause.streakPaused === undefined &&
    cleanedPause.streakPausedUntil === undefined;

  return {
    ...cleaned,
    ...(keepGlobalPause
      ? {
          streakPaused: fallbackPause.streakPaused,
          streakPauseReason: fallbackPause.streakPauseReason,
          streakPausedAt: fallbackPause.streakPausedAt,
          streakPausedUntil: fallbackPause.streakPausedUntil,
        }
      : {}),
    members: mergedMembers,
    tasks: mergedTasks,
    streakGoals: mergeStreakGoalsPreservingExtras(
      cleaned.streakGoals ?? (incoming as HouseholdState).streakGoals,
      fallback.streakGoals,
      preferLocalState
    ),
    customTemplates:
      cleaned.customTemplates && cleaned.customTemplates.length > 0
        ? cleaned.customTemplates
        : fallback.customTemplates ?? [],
    wishGoals: resolvedGoals,
    wishGoal: resolvedGoals.find((g) => g.active) ?? resolvedGoals[0] ?? null,
  };
}

function findChangedTaskIds(prev: HouseholdState, next: HouseholdState): string[] {
  const prevById = new Map(prev.tasks.map((t) => [t.id, t]));
  const changed: string[] = [];
  for (const task of next.tasks) {
    const oldTask = prevById.get(task.id);
    if (
      !oldTask ||
      oldTask.status !== task.status ||
      oldTask.updatedAt !== task.updatedAt ||
      oldTask.skippedDate !== task.skippedDate
    ) {
      changed.push(task.id);
    }
  }
  return changed;
}

export function useHouseholdSync(cloudEnabled: boolean) {
  const [state, setState] = useState<HouseholdState>(INITIAL_HOUSEHOLD_STATE);
  const [hydrated, setHydrated] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("local");
  const [syncError, setSyncError] = useState("");

  const stateRef = useRef<HouseholdState>(INITIAL_HOUSEHOLD_STATE);
  const syncInFlightRef = useRef(false);
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve());
  const pendingWritesRef = useRef(0);
  const lastLocalWriteAtRef = useRef(0);
  const dirtyTaskIdsRef = useRef<Set<string>>(new Set());
  const reloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const applyLocalState = useCallback((next: HouseholdState) => {
    stateRef.current = next;
    setState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Quota/Privacy-Mode ignorieren
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    const hydrate = async () => {
      await Promise.resolve();
      if (cancelled) return;

      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as HouseholdState;
          const merged = mergePreservingExtras(
            parsed,
            INITIAL_HOUSEHOLD_STATE,
            false,
            false
          );
          if (!cancelled) {
            stateRef.current = merged;
            setState(merged);
          }
        }
      } catch {
        // Fallback auf Seed-Daten
      } finally {
        if (!cancelled) setHydrated(true);
      }
    };

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, []);

  const reloadFromCloud = useCallback(async () => {
    const client = getSupabaseClient();
    if (!cloudEnabled || !client) return;
    if (syncInFlightRef.current || pendingWritesRef.current > 0) return;

    const elapsedSinceWrite = Date.now() - lastLocalWriteAtRef.current;
    if (elapsedSinceWrite < WRITE_SETTLE_MS) return;

    syncInFlightRef.current = true;
    try {
      await writeQueueRef.current;
      if (pendingWritesRef.current > 0) return;

      const remote = await fetchHouseholdFromSupabase(client);
      if (!remote || pendingWritesRef.current > 0) return;

      const preferLocalState =
        Date.now() - lastLocalWriteAtRef.current < WRITE_SETTLE_MS;
      const merged = mergePreservingExtras(
        remote,
        stateRef.current,
        preferLocalState,
        true,
        dirtyTaskIdsRef.current
      );
      applyLocalState(merged);
      setSyncError("");
      setSyncStatus("live");
    } catch (err: unknown) {
      setSyncError(err instanceof Error ? err.message : "Sync fehlgeschlagen");
      setSyncStatus("error");
    } finally {
      syncInFlightRef.current = false;
    }
  }, [cloudEnabled, applyLocalState]);

  useEffect(() => {
    if (!hydrated) return;

    const client = getSupabaseClient();
    if (!cloudEnabled || !client) {
      queueMicrotask(() => {
        setSyncStatus("local");
        setSyncError("");
      });
      return;
    }

    let active = true;

    const runInitialSync = async () => {
      queueMicrotask(() => {
        if (active) setSyncStatus("syncing");
      });

      try {
        await writeQueueRef.current;
        const remote = await fetchHouseholdFromSupabase(client);
        if (!active) return;
        if (!remote) {
          setSyncStatus("live");
          return;
        }
        const preferLocalState =
          Date.now() - lastLocalWriteAtRef.current < WRITE_SETTLE_MS;
        const merged = mergePreservingExtras(
          remote,
          stateRef.current,
          preferLocalState,
          true,
          dirtyTaskIdsRef.current
        );
        applyLocalState(merged);
        setSyncError("");
        setSyncStatus("live");
      } catch (err: unknown) {
        if (!active) return;
        setSyncError(err instanceof Error ? err.message : "Sync fehlgeschlagen");
        setSyncStatus("error");
      }
    };

    void runInitialSync();

    let unsubscribe = () => {};
    try {
      unsubscribe = subscribeHouseholdChanges(client, () => {
        if (!active) return;
        if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
        reloadTimerRef.current = setTimeout(() => {
          void reloadFromCloud();
        }, 1200);
      });
    } catch {
      // Realtime-Subscription optional bei blockiertem Socket
    }

    return () => {
      active = false;
      if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
      unsubscribe();
    };
  }, [hydrated, cloudEnabled, applyLocalState, reloadFromCloud]);

  const commitState = useCallback(
    async (updater: (prev: HouseholdState) => HouseholdState) => {
      const prev = stateRef.current;
      const next = updater(prev);
      const changedTaskIds = findChangedTaskIds(prev, next);
      for (const id of changedTaskIds) {
        dirtyTaskIdsRef.current.add(id);
      }
      lastLocalWriteAtRef.current = Date.now();
      applyLocalState(next);

      const client = getSupabaseClient();
      if (!cloudEnabled || !client) return;

      pendingWritesRef.current += 1;
      setSyncStatus("syncing");

      const runWrite = async () => {
        try {
          await upsertHouseholdToSupabase(client, stateRef.current);
          for (const id of changedTaskIds) {
            dirtyTaskIdsRef.current.delete(id);
          }
          lastLocalWriteAtRef.current = Date.now();
          setSyncError("");
          setSyncStatus("live");
        } catch (err: unknown) {
          setSyncError(
            err instanceof Error ? err.message : "Speichern fehlgeschlagen"
          );
          setSyncStatus("error");
        } finally {
          pendingWritesRef.current = Math.max(0, pendingWritesRef.current - 1);
        }
      };

      writeQueueRef.current = writeQueueRef.current.then(runWrite, runWrite);
      await writeQueueRef.current;
    },
    [cloudEnabled, applyLocalState]
  );

  return {
    state,
    hydrated,
    syncStatus,
    syncError,
    commitState,
    reloadFromCloud,
  };
}