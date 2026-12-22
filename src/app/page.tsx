"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createClient } from "@supabase/supabase-js";
import { ActivityLogList } from "@/components/ActivityLogList";
import { AuthGate } from "@/components/AuthGate";
import { ChoreTemplatesBar } from "@/components/ChoreTemplatesBar";
import { CreateTaskForm } from "@/components/CreateTaskForm";
import { DailyCompletionModal } from "@/components/DailyCompletionModal";
import { EditTaskModal } from "@/components/EditTaskModal";
import { HouseholdHeader } from "@/components/HouseholdHeader";
import { MemberCards } from "@/components/MemberCards";
import { ParentPinModal } from "@/components/ParentPinModal";
import { PushToggleButton } from "@/components/PushToggleButton";
import { RedemptionList } from "@/components/RedemptionList";
import { RewardCatalogBar } from "@/components/RewardCatalogBar";
import { ScreenTimeBar } from "@/components/ScreenTimeBar";
import { StreakGoalsCard } from "@/components/StreakGoalsCard";
import { TaskList } from "@/components/TaskList";
import { WishGoalCard } from "@/components/WishGoalCard";
import { CHORE_TEMPLATES, type ChoreTemplate } from "@/data/choreTemplates";
import { INITIAL_HOUSEHOLD_STATE } from "@/data/seed";
import { useHouseholdActions } from "@/hooks/useHouseholdActions";
import { useHouseholdAuth } from "@/hooks/useHouseholdAuth";
import { useHouseholdSync } from "@/hooks/useHouseholdSync";
import { useParentPin } from "@/hooks/useParentPin";
import { appendActivityLog } from "@/lib/activityLog";
import { applyDueChoreResets } from "@/lib/choreReset";
import { fetchLinkedMemberSession } from "@/lib/householdDb";
import { mapEmailToMemberId } from "@/lib/householdAuthMap";
import { sanitizeWishGoals } from "@/lib/householdFormat";
import { getBerlinTodayKey, isPauseActive } from "@/lib/streakPause";
import type { Cadence, ChoreTask, FamilyMember, Role, StreakGoal } from "@/types/household";

const emptySubscribe = () => () => {};
const DEFAULT_TEMPLATE_AREA: ChoreTemplate["area"] =
  CHORE_TEMPLATES[0]?.area ?? "Zimmer";

function resolveTemplateArea(inputArea?: string): ChoreTemplate["area"] {
  if (!inputArea) return DEFAULT_TEMPLATE_AREA;
  const match = CHORE_TEMPLATES.find((t) => t.area === inputArea);
  return match ? match.area : (inputArea as ChoreTemplate["area"]);
}

function getTaskStatusRank(status: ChoreTask["status"] | string): number {
  switch (status) {
    case "open":
    case "assigned":
    case "pending":
    case "todo":
      return 0;
    case "completed":
    case "pending_approval":
    case "awaiting_approval":
      return 1;
    default:
      return 2;
  }
}

function getCadenceRank(cadence: Cadence): number {
  switch (cadence) {
    case "daily":
      return 0;
    case "weekly":
      return 1;
    case "monthly":
      return 2;
    case "once":
    default:
      return 3;
  }
}

function isOpenForAllTask(task: ChoreTask): boolean {
  const candidate = task as ChoreTask & {
    openForAll?: boolean;
    assigneeIds?: string[] | null;
    assignedToId?: string | null;
  };
  if (candidate.openForAll === true) return true;
  if (!task.assigneeId || task.assigneeId === "any") return true;
  if (Array.isArray(candidate.assigneeIds) && candidate.assigneeIds.length === 0) {
    return true;
  }
  return false;
}

type TaskWithPause = ChoreTask & {
  streak?: ChoreTask["streak"] & { pausedUntil?: string };
};

type GoalWithPause = StreakGoal & {
  paused?: boolean;
  pausedUntil?: string;
};

function isTaskStreakPausedNow(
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

export default function HomePage() {
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const auth = useHouseholdAuth();
  const cloudEnabled = auth.supabaseConfigured && Boolean(auth.session);
  const { state, syncStatus, syncError, commitState } =
    useHouseholdSync(cloudEnabled);

  const [selectedUserId, setSelectedUserId] = useState<string>("mia");
  const [sessionOverrideUserId, setSessionOverrideUserId] = useState<{
    sessionKey: string;
    memberId: string;
  } | null>(null);
  const [linkedAccount, setLinkedAccount] = useState<{
    sessionKey: string;
    memberId: string;
    role: Role;
  } | null>(null);
  const [filterCadence, setFilterCadence] = useState<Cadence | "all">("all");
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const [showDailyCelebration, setShowDailyCelebration] = useState(false);
  const autoResetSignatureRef = useRef<string | null>(null);
  const dailyCelebrationKeyRef = useRef<string | null>(null);

  const sessionKey = auth.session?.user?.id ?? null;
  const stateWithPause = state as typeof state & { streakPausedUntil?: string };
  const globalPausedUntil = stateWithPause.streakPausedUntil;
  const streakGoalsWithPause = useMemo(
    () => (state.streakGoals ?? []) as GoalWithPause[],
    [state.streakGoals]
  );

  useEffect(() => {
    let active = true;
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (!sessionKey || !auth.supabaseConfigured || !url || !anonKey) {
      return () => {
        active = false;
      };
    }

    const supabase = createClient(url, anonKey);

    void fetchLinkedMemberSession(supabase)
      .then((linked) => {
        if (!active || !linked) return;
        setLinkedAccount({
          sessionKey,
          memberId: linked.memberId,
          role: linked.role,
        });
      })
      .catch(() => {
        // Fallback auf Email-Mapping unten
      });

    return () => {
      active = false;
    };
  }, [sessionKey, auth.supabaseConfigured]);

  const members: FamilyMember[] =
    state.members.length > 0 ? state.members : INITIAL_HOUSEHOLD_STATE.members;

  const wishGoals = useMemo(
    () => sanitizeWishGoals(state.wishGoals, state.wishGoal),
    [state.wishGoals, state.wishGoal]
  );

  const hiddenTemplateIds = useMemo(
    () => state.hiddenTemplateIds ?? [],
    [state.hiddenTemplateIds]
  );

  const deletedTemplateIds = useMemo(
    () => state.deletedTemplateIds ?? [],
    [state.deletedTemplateIds]
  );

  const activeLinkedAccount =
    sessionKey && linkedAccount && linkedAccount.sessionKey === sessionKey
      ? linkedAccount
      : null;

  const mappedSessionMemberId = useMemo(() => {
    if (!sessionKey) return null;
    if (activeLinkedAccount?.memberId) return activeLinkedAccount.memberId;
    return mapEmailToMemberId(auth.userEmail, members) ?? null;
  }, [sessionKey, activeLinkedAccount, auth.userEmail, members]);

  const isChildAccount = useMemo(() => {
    if (!sessionKey) return false;
    if (activeLinkedAccount) return activeLinkedAccount.role === "child";
    const mappedMember = members.find((m) => m.id === mappedSessionMemberId);
    return mappedMember?.role === "child";
  }, [sessionKey, activeLinkedAccount, members, mappedSessionMemberId]);

  const activeUserId = useMemo(() => {
    if (isChildAccount && mappedSessionMemberId) {
      return mappedSessionMemberId;
    }
    if (
      sessionKey &&
      sessionOverrideUserId &&
      sessionOverrideUserId.sessionKey === sessionKey
    ) {
      return sessionOverrideUserId.memberId;
    }
    if (sessionKey && mappedSessionMemberId) {
      return mappedSessionMemberId;
    }
    return selectedUserId;
  }, [
    isChildAccount,
    sessionKey,
    sessionOverrideUserId,
    mappedSessionMemberId,
    selectedUserId,
  ]);

  const pin = useParentPin((memberId) => {
    if (isChildAccount) return;
    setSelectedUserId(memberId);
    if (sessionKey) {
      setSessionOverrideUserId({ sessionKey, memberId });
    }
  });

  useEffect(() => {
    if (!mounted) return;

    const todayKey = getBerlinTodayKey();
    const globalPauseActive = isPauseActive(
      Boolean(state.streakPaused),
      globalPausedUntil,
      todayKey
    );

    const expiredGlobalPause =
      Boolean(state.streakPaused) &&
      Boolean(globalPausedUntil) &&
      !globalPauseActive;

    const expiredGoalIds = (state.streakGoals ?? [])
      .filter((g) => {
        const gWithUntil = g as GoalWithPause;
        return (
          Boolean(gWithUntil.paused) &&
          Boolean(gWithUntil.pausedUntil) &&
          !isPauseActive(gWithUntil.paused, gWithUntil.pausedUntil, todayKey)
        );
      })
      .map((g) => g.id);

    const expiredTaskIds = state.tasks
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

    const resetOptions = {
      globalPaused: globalPauseActive,
      globalScheduleMode: state.streakScheduleMode ?? "daily",
    };

    const signature = [
      todayKey,
      globalPauseActive ? "1" : "0",
      globalPausedUntil ?? "",
      expiredGlobalPause ? "exp" : "ok",
      expiredGoalIds.join(","),
      expiredTaskIds.join(","),
      state.streakScheduleMode ?? "daily",
      ...state.tasks.map(
        (t) =>
          `${t.id}:${t.status}:${t.cadence}:${t.updatedAt}:${t.streak?.count ?? 0}:${t.streak?.paused ? 1 : 0}:${(t as TaskWithPause).streak?.pausedUntil ?? ""}:${t.streak?.scheduleMode ?? ""}`
      ),
    ].join("|");

    if (autoResetSignatureRef.current === signature) return;
    autoResetSignatureRef.current = signature;

    const { resetCount } = applyDueChoreResets(
      state.tasks,
      new Date(),
      resetOptions
    );
    const hasExpiredPause =
      expiredGlobalPause || expiredGoalIds.length > 0 || expiredTaskIds.length > 0;

    if (resetCount === 0 && !hasExpiredPause) return;

    void Promise.resolve(
      commitState((prev) => {
        const prevWithPause = prev as typeof prev & { streakPausedUntil?: string };
        const prevGlobalActive = isPauseActive(
          Boolean(prev.streakPaused),
          prevWithPause.streakPausedUntil,
          todayKey
        );
        const result = applyDueChoreResets(prev.tasks, new Date(), {
          globalPaused: prevGlobalActive,
          globalScheduleMode: prev.streakScheduleMode ?? "daily",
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
          Boolean(prev.streakPaused) &&
          Boolean(prevWithPause.streakPausedUntil) &&
          !prevGlobalActive;

        const changedGoals =
          nextGoals.some((g, i) => g !== (prev.streakGoals ?? [])[i]);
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
        } as typeof prev;
      })
    ).then(() => {
      if (resetCount > 0) {
        setResetNotice(
          `${resetCount} wiederkehrende Aufgabe(n) automatisch zurückgesetzt.`
        );
      }
    });
  }, [
    mounted,
    state.tasks,
    state.streakGoals,
    state.streakPaused,
    globalPausedUntil,
    state.streakScheduleMode,
    commitState,
  ]);

  const activeUser: FamilyMember = useMemo(
    () =>
      members.find((m) => m.id === activeUserId) ??
      members.find((m) => m.id === "mia") ??
      members[0] ??
      INITIAL_HOUSEHOLD_STATE.members[0],
    [members, activeUserId]
  );

  const isParent =
    !isChildAccount && activeUser.role === "parent" && pin.parentUnlocked;

  const childMember = useMemo(() => {
    if (isChildAccount) return activeUser;
    return members.find((m) => m.role === "child");
  }, [isChildAccount, activeUser, members]);

  const miaDailyTasks = useMemo(() => {
    const childId = childMember?.id ?? "mia";
    const todayKey = getBerlinTodayKey();
    return state.tasks.filter(
      (t) =>
        t.cadence === "daily" &&
        (t.assigneeId === childId || t.assigneeId === "any") &&
        !isTaskStreakPausedNow(
          t,
          Boolean(state.streakPaused),
          globalPausedUntil,
          streakGoalsWithPause,
          todayKey
        )
    );
  }, [
    state.tasks,
    childMember?.id,
    state.streakPaused,
    globalPausedUntil,
    streakGoalsWithPause,
  ]);

  const allMiaDailyDone =
    miaDailyTasks.length > 0 && miaDailyTasks.every((t) => t.status !== "open");

  useEffect(() => {
    if (!mounted || !allMiaDailyDone || typeof window === "undefined") return;
    if (!isChildAccount && activeUser.id !== (childMember?.id ?? "mia")) return;

    const todayKey = getBerlinTodayKey();
    const storageKey = `household:mia-daily-celebrated:${todayKey}`;
    if (dailyCelebrationKeyRef.current === storageKey) return;
    if (window.localStorage.getItem(storageKey)) {
      dailyCelebrationKeyRef.current = storageKey;
      return;
    }

    dailyCelebrationKeyRef.current = storageKey;
    window.localStorage.setItem(storageKey, "1");
    setShowDailyCelebration(true);

    if ("Notification" in window && Notification.permission === "granted") {
      try {
        new Notification(`Glückwunsch, ${childMember?.name ?? "Mia"}!`, {
          body: `Toll gemacht – alle ${miaDailyTasks.length} täglichen Aufgaben für heute sind erledigt.`,
        });
      } catch {
        // Fallback bleibt das Modal
      }
    }
  }, [
    mounted,
    allMiaDailyDone,
    isChildAccount,
    activeUser.id,
    childMember?.id,
    childMember?.name,
    miaDailyTasks.length,
  ]);

  const headerMembers = useMemo(() => {
    if (isChildAccount) {
      return members.filter((m) => m.id === activeUser.id);
    }
    return members;
  }, [isChildAccount, members, activeUser.id]);

  const visibleRedemptions = useMemo(() => {
    if (!isChildAccount) return state.redemptions;
    return state.redemptions.filter((r) => r.memberId === activeUser.id);
  }, [isChildAccount, state.redemptions, activeUser.id]);

  const closeEditModal = useCallback(() => setEditingTaskId(null), []);

  const actions = useHouseholdActions({
    state,
    members,
    childMember,
    activeUser,
    isParent,
    accessToken: auth.session?.access_token ?? null,
    commitState,
    resolveTemplateArea,
    onCloseEditModal: closeEditModal,
    onResetNotice: setResetNotice,
  });

  const editingTask = useMemo(
    () => state.tasks.find((t) => t.id === editingTaskId) ?? null,
    [state.tasks, editingTaskId]
  );

  const visibleTasks = useMemo(() => {
    const todayKey = getBerlinTodayKey();
    const filtered = state.tasks.filter((t) => {
      if (filterCadence !== "all" && t.cadence !== filterCadence) return false;
      if (
        isTaskStreakPausedNow(
          t,
          Boolean(state.streakPaused),
          globalPausedUntil,
          streakGoalsWithPause,
          todayKey
        )
      ) {
        return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      const rankDiff = getTaskStatusRank(a.status) - getTaskStatusRank(b.status);
      if (rankDiff !== 0) return rankDiff;

      const cadenceDiff = getCadenceRank(a.cadence) - getCadenceRank(b.cadence);
      if (cadenceDiff !== 0) return cadenceDiff;

      const openForAllDiff = Number(isOpenForAllTask(b)) - Number(isOpenForAllTask(a));
      if (openForAllDiff !== 0) return openForAllDiff;

      return (a.title ?? "").localeCompare(b.title ?? "", "de", {
        sensitivity: "base",
      });
    });
  }, [
    state.tasks,
    state.streakPaused,
    globalPausedUntil,
    streakGoalsWithPause,
    filterCadence,
  ]);

  const openForAllTasks = useMemo(
    () => visibleTasks.filter((t) => isOpenForAllTask(t)),
    [visibleTasks]
  );

  function selectMember(memberId: string) {
    if (isChildAccount) return;
    const target = members.find((m) => m.id === memberId);
    if (!target) return;

    if (target.role === "child" || pin.parentUnlocked) {
      setSelectedUserId(memberId);
      if (sessionKey) {
        setSessionOverrideUserId({ sessionKey, memberId });
      }
      return;
    }

    pin.openPinForMember(memberId);
  }

  function handleSignOut() {
    autoResetSignatureRef.current = null;
    dailyCelebrationKeyRef.current = null;
    setEditingTaskId(null);
    setResetNotice(null);
    setShowDailyCelebration(false);
    setSessionOverrideUserId(null);
    setLinkedAccount(null);
    pin.lockParentMode();
    setSelectedUserId("mia");
    void auth.handleSignOut();
  }

  if (!mounted || !auth.authReady) {
    return (
      <main className="mx-auto flex min-h-[60vh] max-w-md items-center justify-center px-4">
        <p className="text-sm text-slate-400">Anmeldung wird geprüft...</p>
      </main>
    );
  }

  if (auth.supabaseConfigured && !auth.session) {
    return (
      <AuthGate
        username={auth.loginUsername}
        password={auth.loginPassword}
        error={auth.loginError}
        loading={auth.loginLoading}
        onUsernameChange={auth.setLoginUsername}
        onPasswordChange={auth.setLoginPassword}
        onSubmit={auth.handleLogin}
      />
    );
  }

  const wishGoalSection = childMember ? (
    <WishGoalCard
      key={`wish-goal-${isParent ? "parent" : "child"}`}
      child={childMember}
      wishGoals={wishGoals}
      tasks={state.tasks}
      isParent={isParent}
      defaultCollapsed={isParent}
      onSaveGoal={actions.saveWishGoal}
      onSetActiveGoal={actions.setActiveWishGoal}
      onDeleteGoal={actions.deleteWishGoal}
    />
  ) : null;

  const rewardCatalogSection = childMember ? (
    !isParent && activeUser.id === childMember.id ? (
      <RewardCatalogBar
        child={childMember}
        customItems={state.customRewardCatalog ?? []}
        hiddenDefaultIds={state.hiddenDefaultRewardIds ?? []}
        allowRequest={true}
        canManage={false}
        onRequestReward={actions.requestReward}
      />
    ) : isParent ? (
      <RewardCatalogBar
        child={childMember}
        customItems={state.customRewardCatalog ?? []}
        hiddenDefaultIds={state.hiddenDefaultRewardIds ?? []}
        allowRequest={false}
        canManage={true}
        onRequestReward={actions.requestReward}
        onSaveCustomItem={actions.saveCustomRewardItem}
        onDeleteCustomItem={actions.deleteCustomRewardItem}
        onHideDefaultItem={actions.hideDefaultRewardItem}
      />
    ) : null
  ) : null;

  return (
    <main className="mx-auto max-w-4xl space-y-6 px-4 py-6">
      <HouseholdHeader
        members={headerMembers}
        activeUserId={activeUser.id}
        parentUnlocked={isChildAccount ? false : pin.parentUnlocked}
        lockProfileSwitcher={isChildAccount}
        showSignOut={Boolean(auth.session)}
        syncStatus={syncStatus}
        syncError={syncError}
        onSelectMember={selectMember}
        onLockParent={() => {
          pin.lockParentMode();
          setSelectedUserId("mia");
          if (sessionKey) {
            setSessionOverrideUserId({ sessionKey, memberId: "mia" });
          }
        }}
        onSignOut={handleSignOut}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <span className="text-xs text-slate-400">
          Geräte-Benachrichtigungen für{" "}
          <strong className="text-slate-200">{activeUser.name}</strong>
        </span>
        <PushToggleButton
          activeUser={activeUser}
          accessToken={auth.session?.access_token ?? null}
        />
      </div>

      {resetNotice && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
          <span>{resetNotice}</span>
          <button
            type="button"
            onClick={() => setResetNotice(null)}
            className="text-emerald-300 underline hover:text-emerald-100"
          >
            Ausblenden
          </button>
        </div>
      )}

      <MemberCards
        members={headerMembers}
        tasks={visibleTasks}
        activeUserId={activeUser.id}
        isParent={isParent}
        onMarkCompleted={actions.markCompleted}
        onApprove={actions.approveTask}
        onReopen={actions.reopenTask}
        onEditTask={(task) => setEditingTaskId(task.id)}
      />

      {openForAllTasks.length > 0 && (
        <TaskList
          tasks={openForAllTasks}
          members={headerMembers}
          filterCadence={filterCadence}
          isParent={isParent}
          onFilterChange={setFilterCadence}
          onMarkCompleted={actions.markCompleted}
          onApprove={actions.approveTask}
          onReopen={actions.reopenTask}
          onEditTask={(task) => setEditingTaskId(task.id)}
        />
      )}

      {!isParent && wishGoalSection}

      {childMember && (
        <StreakGoalsCard
          child={childMember}
          streakGoals={state.streakGoals ?? []}
          tasks={state.tasks}
          isParent={isParent}
          streakPaused={Boolean(state.streakPaused)}
          streakPauseReason={state.streakPauseReason ?? ""}
          streakPausedUntil={globalPausedUntil ?? ""}
          streakScheduleMode={state.streakScheduleMode ?? "daily"}
          onToggleGlobalPause={actions.toggleGlobalStreakPause}
          onChangeGlobalScheduleMode={actions.changeGlobalStreakScheduleMode}
          onSaveGoal={actions.saveStreakGoal}
          onDeleteGoal={actions.deleteStreakGoal}
          onClaimBonus={actions.claimStreakGoalBonus}
          onClaimMilestone={actions.claimStreakMilestoneBonus}
        />
      )}

      {childMember && (
        <ScreenTimeBar
          child={childMember}
          onRequest={actions.requestScreenTime}
        />
      )}

      {!isParent && rewardCatalogSection}

      <RedemptionList
        redemptions={visibleRedemptions}
        isParent={isParent}
        onFulfill={actions.fulfillRedemption}
        onReject={actions.rejectRedemption}
        onRevertFulfilled={actions.revertFulfilledRedemption}
        onDelete={actions.deleteRedemption}
      />

      {isParent && (
        <ChoreTemplatesBar
          members={members}
          customTemplates={state.customTemplates ?? []}
          hiddenTemplateIds={hiddenTemplateIds}
          deletedTemplateIds={deletedTemplateIds}
          onApplyTemplate={actions.applyTemplate}
          onSaveCustomTemplate={actions.saveCustomTemplate}
          onDeleteCustomTemplate={actions.deleteCustomTemplate}
          onDeleteTemplate={actions.deleteCatalogTemplate}
          onHideTemplate={actions.hideTemplate}
        />
      )}

      {isParent && <CreateTaskForm onCreate={actions.createTask} />}

      {!isChildAccount && (
        <ActivityLogList entries={state.activityLog ?? []} defaultOpen={false} />
      )}

      {isParent && wishGoalSection}
      {isParent && rewardCatalogSection}

      {isParent && (
        <footer className="flex flex-wrap items-center justify-end gap-4 pt-2">
          <button
            type="button"
            onClick={actions.runManualReset}
            className="text-xs text-slate-400 underline hover:text-slate-200"
          >
            Fällige Resets prüfen
          </button>
          <button
            type="button"
            onClick={actions.resetDemo}
            className="text-xs text-slate-500 underline hover:text-slate-300"
          >
            Demo-Daten zurücksetzen
          </button>
        </footer>
      )}

      <DailyCompletionModal
        open={showDailyCelebration}
        childName={childMember?.name ?? "Mia"}
        completedCount={miaDailyTasks.length}
        onClose={() => setShowDailyCelebration(false)}
      />

      {isParent && editingTask && (
        <EditTaskModal
          key={editingTask.id}
          task={editingTask}
          members={members}
          onSave={actions.updateTask}
          onDelete={actions.deleteTask}
          onClose={closeEditModal}
        />
      )}

      {!isChildAccount && pin.pinModalMode && (
        <ParentPinModal
          mode={pin.pinModalMode === "setup" ? "setup" : "unlock"}
          pinInput={pin.pinInput}
          pinError={pin.pinError ?? ""}
          onPinChange={pin.setPinInput}
          onSubmit={pin.submitPin}
          onResetPin={pin.resetPinToSetup}
          onClose={pin.closePinModal}
        />
      )}
    </main>
  );
}