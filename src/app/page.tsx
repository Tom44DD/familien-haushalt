"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { ActivityLogList } from "@/components/ActivityLogList";
import { AuthGate } from "@/components/AuthGate";
import { CelebrationModal } from "@/components/CelebrationModal";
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
import { useActiveHouseholdMember } from "@/hooks/useActiveHouseholdMember";
import { useDailyCelebration } from "@/hooks/useDailyCelebration";
import { useHouseholdActions } from "@/hooks/useHouseholdActions";
import { useHouseholdAuth } from "@/hooks/useHouseholdAuth";
import { useHouseholdSync } from "@/hooks/useHouseholdSync";
import { useParentPin } from "@/hooks/useParentPin";
import { useStreakAutoReset } from "@/hooks/useStreakAutoReset";
import {
  type StreakGoalProgress,
  useStreakCelebration,
} from "@/hooks/useStreakCelebration";
import { sanitizeWishGoals } from "@/lib/householdFormat";
import { getBerlinTodayKey } from "@/lib/streakPause";
import { type GoalWithPause, isTaskStreakPausedNow } from "@/lib/streakPauseState";
import { getSupabaseClient } from "@/lib/supabase";
import {
  getBerlinDateKey,
  isApprovedTaskHiddenUntilNextCycle,
  isCustomTaskDueOnDate,
  isLastDayOfMonth,
  isLastDayOfWeek,
  isWeekdayBerlin,
} from "@/lib/taskCadenceReset";
import type { Cadence, ChoreTask, FamilyMember, StreakGoal } from "@/types/household";

const emptySubscribe = () => () => {};
const DEFAULT_TEMPLATE_AREA: ChoreTemplate["area"] =
  CHORE_TEMPLATES[0]?.area ?? "Zimmer";

function resolveTemplateArea(inputArea?: string): ChoreTemplate["area"] {
  if (!inputArea) return DEFAULT_TEMPLATE_AREA;
  const match = CHORE_TEMPLATES.find((t) => t.area === inputArea);
  return match ? match.area : (inputArea as ChoreTemplate["area"]);
}

function normalizeDueDateKey(dueDate?: string): string | null {
  if (!dueDate) return null;
  const trimmed = dueDate.trim();
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
  if (match) return match[1];
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return getBerlinDateKey(parsed);
}

function isDueOnceTodayOrOverdue(task: ChoreTask, todayKey: string): boolean {
  if (task.cadence !== "once" || task.status === "approved") return false;
  const dueKey = normalizeDueDateKey(task.dueDate);
  if (!dueKey) return false;
  return dueKey <= todayKey;
}

function isOverdueOnceTask(task: ChoreTask, todayKey: string): boolean {
  if (task.cadence !== "once" || task.status !== "open") return false;
  const dueKey = normalizeDueDateKey(task.dueDate);
  if (!dueKey) return false;
  return dueKey < todayKey;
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
    case "weekdays":
      return 1;
    case "custom":
      return 2;
    case "weekly":
      return 3;
    case "monthly":
      return 4;
    case "once":
    default:
      return 5;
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

function formatGoalRewardText(goal: StreakGoal): string | undefined {
  const amount = Number(goal.rewardAmount);
  if (!Number.isFinite(amount) || amount <= 0) return undefined;
  if (goal.rewardType === "money_eur") {
    return `${new Intl.NumberFormat("de-DE", {
      style: "currency",
      currency: "EUR",
    }).format(amount)} Bonus`;
  }
  return `${amount} Min. Spielzeit`;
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

  const members: FamilyMember[] =
    state.members.length > 0 ? state.members : INITIAL_HOUSEHOLD_STATE.members;

  const defaultChildId = useMemo(
    () => members.find((m) => m.role === "child")?.id ?? members[0]?.id ?? "mia",
    [members]
  );

  const [selectedUserId, setSelectedUserId] = useState<string>(defaultChildId);
  const [sessionOverrideUserId, setSessionOverrideUserId] = useState<{
    sessionKey: string;
    memberId: string;
  } | null>(null);
  const [filterCadence, setFilterCadence] = useState<Cadence | "all">("all");
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const [celebrationResetSignal, setCelebrationResetSignal] = useState(0);
  const [shoppingDiscussionCount, setShoppingDiscussionCount] = useState(0);
  const autoResetSignatureRef = useRef<string | null>(null);

  const sessionKey = auth.session?.user?.id ?? null;
  const stateWithPause = state as typeof state & {
    streakPaused?: boolean;
    streakPauseReason?: string;
    streakPausedAt?: string;
    streakPausedUntil?: string;
    streakScheduleMode?: "daily" | "weekdays";
  };
  const globalPausedUntil = stateWithPause.streakPausedUntil;
  const streakGoalsWithPause = useMemo(
    () => (state.streakGoals ?? []) as GoalWithPause[],
    [state.streakGoals]
  );

  const { isChildAccount, activeUserId, clearLinkedAccount } =
    useActiveHouseholdMember({
      sessionKey,
      supabaseConfigured: auth.supabaseConfigured,
      userEmail: auth.userEmail,
      members,
      selectedUserId,
      sessionOverrideUserId,
    });

  useEffect(() => {
    if (!cloudEnabled) return;
    const supabaseClient = getSupabaseClient();
    if (!supabaseClient) return;
    let active = true;

    const loadDiscussionCount = async () => {
      try {
        const { count, error } = await supabaseClient
          .from("shopping_items")
          .select("id", { count: "exact", head: true })
          .eq("checked", false)
          .eq("needs_discussion", true);
        if (!error && active) {
          setShoppingDiscussionCount(count ?? 0);
        }
      } catch {
        // Tabelle ggf. noch nicht migriert
      }
    };

    void loadDiscussionCount();

    const channel = supabaseClient
      .channel("home-shopping-badge")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "shopping_items" },
        () => {
          void loadDiscussionCount();
        }
      )
      .subscribe();

    return () => {
      active = false;
      void supabaseClient.removeChannel(channel);
    };
  }, [cloudEnabled]);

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

  const pin = useParentPin((memberId) => {
    if (isChildAccount) return;
    setSelectedUserId(memberId);
    if (sessionKey) {
      setSessionOverrideUserId({ sessionKey, memberId });
    }
  });

  useStreakAutoReset({
    mounted,
    state,
    commitState,
    onResetNotice: setResetNotice,
    resetSignatureRef: autoResetSignatureRef,
  });

  const activeUser: FamilyMember = useMemo(
    () =>
      members.find((m) => m.id === activeUserId) ??
      members.find((m) => m.id === defaultChildId) ??
      members[0] ??
      INITIAL_HOUSEHOLD_STATE.members[0],
    [members, activeUserId, defaultChildId]
  );

  const isParent =
    !isChildAccount && activeUser.role === "parent" && pin.parentUnlocked;

  const childMember = useMemo(() => {
    if (isChildAccount) return activeUser;
    return members.find((m) => m.role === "child");
  }, [isChildAccount, activeUser, members]);

  const childId = childMember?.id ?? defaultChildId;
  const isChildContext = isChildAccount || activeUser.id === childId;

  const todayKey = mounted ? getBerlinTodayKey() : "";

  const { miaDailyTasks, miaSkippedTodayCount } = useMemo(() => {
    if (!todayKey) {
      return { miaDailyTasks: [] as ChoreTask[], miaSkippedTodayCount: 0 };
    }
    const now = new Date(`${todayKey}T12:00:00+01:00`);
    const effectiveNow = Number.isNaN(now.getTime()) ? new Date() : now;
    const globalPaused = Boolean(stateWithPause.streakPaused);

    const tasks: ChoreTask[] = [];
    let skippedCount = 0;

    for (const t of state.tasks) {
      const isForChild = t.assigneeId === childId || t.assigneeId === "any";
      if (!isForChild) continue;
      if (isApprovedTaskHiddenUntilNextCycle(t, effectiveNow)) continue;
      if (
        isTaskStreakPausedNow(
          t,
          globalPaused,
          globalPausedUntil,
          streakGoalsWithPause,
          todayKey
        )
      ) {
        continue;
      }

      if (t.cadence === "daily") {
        if (t.skippedDate === todayKey) {
          skippedCount += 1;
        } else {
          tasks.push(t);
        }
        continue;
      }

      if (t.cadence === "weekdays") {
        if (!isWeekdayBerlin(effectiveNow)) continue;
        if (t.skippedDate === todayKey) {
          skippedCount += 1;
        } else {
          tasks.push(t);
        }
        continue;
      }

      if (t.cadence === "custom") {
        if (!isCustomTaskDueOnDate(t, effectiveNow)) continue;
        if (t.skippedDate === todayKey) {
          skippedCount += 1;
        } else {
          tasks.push(t);
        }
        continue;
      }

      if (t.cadence === "weekly") {
        if (isLastDayOfWeek(effectiveNow) && t.status !== "approved") {
          tasks.push(t);
        }
        continue;
      }

      if (t.cadence === "monthly") {
        if (isLastDayOfMonth(effectiveNow) && t.status !== "approved") {
          tasks.push(t);
        }
        continue;
      }

      if (isDueOnceTodayOrOverdue(t, todayKey)) {
        tasks.push(t);
      }
    }

    return { miaDailyTasks: tasks, miaSkippedTodayCount: skippedCount };
  }, [
    state.tasks,
    childId,
    todayKey,
    stateWithPause.streakPaused,
    globalPausedUntil,
    streakGoalsWithPause,
  ]);

  const allMiaDailyDone =
    miaDailyTasks.length > 0 && miaDailyTasks.every((t) => t.status !== "open");

  const {
    showCelebration: showDailyCelebration,
    closeCelebration: closeDailyCelebration,
  } = useDailyCelebration({
    mounted,
    allDailyDone: allMiaDailyDone,
    isChildAccount: isChildContext,
    activeUserId: activeUser.id,
    childId,
    childName: childMember?.name ?? "Mia",
    completedCount: miaDailyTasks.length,
    resetSignal: celebrationResetSignal,
  });

  const streakCelebrationGoals = useMemo<StreakGoalProgress[]>(() => {
    if (!mounted || !childMember || !isChildContext) return [];
    const goals = state.streakGoals ?? [];
    const maxTaskStreak = Math.max(
      0,
      ...state.tasks
        .filter((t) => t.assigneeId === childId && t.streak?.enabled)
        .map((t) => Number(t.streak?.count) || 0)
    );
    const memberStreak = Number(childMember.streakDays) || 0;

    return goals.map((g) => {
      const goalWithExtras = g as StreakGoal & {
        milestones?: number[];
        claimedMilestones?: number[];
      };
      const currentDays = Math.max(memberStreak, maxTaskStreak);
      const targetDays = Math.max(1, Number(g.targetDays) || 7);

      return {
        id: g.id,
        title: g.title,
        currentDays,
        targetDays,
        milestones: goalWithExtras.milestones,
        claimedMilestones: goalWithExtras.claimedMilestones,
        completed: currentDays >= targetDays,
        rewardText: formatGoalRewardText(g),
      };
    });
  }, [mounted, childMember, isChildContext, state.streakGoals, state.tasks, childId]);

  const {
    activeCelebration: activeStreakCelebration,
    closeCelebration: closeStreakCelebration,
  } = useStreakCelebration({
    memberId: childId,
    goals: streakCelebrationGoals,
    blockedByDailyModal: showDailyCelebration,
  });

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

  const activeTasksForCards = useMemo(() => {
    if (!todayKey) return state.tasks;
    const now = new Date(`${todayKey}T12:00:00+01:00`);
    const effectiveNow = Number.isNaN(now.getTime()) ? new Date() : now;
    return state.tasks.filter((t) => {
      if (isApprovedTaskHiddenUntilNextCycle(t, effectiveNow)) return false;
      if (
        isTaskStreakPausedNow(
          t,
          Boolean(stateWithPause.streakPaused),
          globalPausedUntil,
          streakGoalsWithPause,
          todayKey
        )
      ) {
        return false;
      }
      return true;
    });
  }, [
    state.tasks,
    todayKey,
    stateWithPause.streakPaused,
    globalPausedUntil,
    streakGoalsWithPause,
  ]);

  const visibleTasks = useMemo(() => {
    const now = todayKey ? new Date(`${todayKey}T12:00:00+01:00`) : new Date();
    const effectiveNow = Number.isNaN(now.getTime()) ? new Date() : now;
    const filtered = activeTasksForCards.filter((t) => {
      if (filterCadence === "all") return true;
      const matchesCadence = t.cadence === filterCadence;
      const pinnedIntoDaily =
        filterCadence === "daily" &&
        todayKey !== "" &&
        (isDueOnceTodayOrOverdue(t, todayKey) ||
          (t.cadence === "weekdays" && isWeekdayBerlin(effectiveNow)) ||
          (t.cadence === "custom" && isCustomTaskDueOnDate(t, effectiveNow)) ||
          (t.cadence === "weekly" &&
            isLastDayOfWeek(effectiveNow) &&
            t.status !== "approved") ||
          (t.cadence === "monthly" &&
            isLastDayOfMonth(effectiveNow) &&
            t.status !== "approved"));
      return matchesCadence || pinnedIntoDaily;
    });

    return [...filtered].sort((a, b) => {
      const aSkipped =
        todayKey !== "" &&
        (a.cadence === "daily" ||
          a.cadence === "weekdays" ||
          a.cadence === "custom") &&
        a.skippedDate === todayKey;
      const bSkipped =
        todayKey !== "" &&
        (b.cadence === "daily" ||
          b.cadence === "weekdays" ||
          b.cadence === "custom") &&
        b.skippedDate === todayKey;
      if (aSkipped !== bSkipped) return aSkipped ? 1 : -1;

      const rankDiff = getTaskStatusRank(a.status) - getTaskStatusRank(b.status);
      if (rankDiff !== 0) return rankDiff;

      if (todayKey !== "") {
        const aOverdue = isOverdueOnceTask(a, todayKey);
        const bOverdue = isOverdueOnceTask(b, todayKey);
        if (aOverdue !== bOverdue) return aOverdue ? -1 : 1;

        const aPinned = isDueOnceTodayOrOverdue(a, todayKey);
        const bPinned = isDueOnceTodayOrOverdue(b, todayKey);
        if (aPinned !== bPinned) return aPinned ? -1 : 1;
      }

      const cadenceDiff = getCadenceRank(a.cadence) - getCadenceRank(b.cadence);
      if (cadenceDiff !== 0) return cadenceDiff;

      const openForAllDiff = Number(isOpenForAllTask(b)) - Number(isOpenForAllTask(a));
      if (openForAllDiff !== 0) return openForAllDiff;

      return (a.title ?? "").localeCompare(b.title ?? "", "de", {
        sensitivity: "base",
      });
    });
  }, [activeTasksForCards, filterCadence, todayKey]);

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
    setCelebrationResetSignal((n) => n + 1);
    setEditingTaskId(null);
    setResetNotice(null);
    closeDailyCelebration();
    closeStreakCelebration();
    setSessionOverrideUserId(null);
    clearLinkedAccount();
    pin.lockParentMode();
    setSelectedUserId(defaultChildId);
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
          setSelectedUserId(defaultChildId);
          if (sessionKey) {
            setSessionOverrideUserId({ sessionKey, memberId: defaultChildId });
          }
        }}
        onSignOut={handleSignOut}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <span className="text-xs text-slate-400">
          Geräte-Benachrichtigungen für{" "}
          <strong className="text-slate-200">{activeUser.name}</strong>
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/einkaufen"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700"
          >
            <span>Einkaufsliste</span>
            {shoppingDiscussionCount > 0 && (
              <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-semibold text-slate-950">
                {shoppingDiscussionCount}
              </span>
            )}
          </Link>
          <PushToggleButton
            activeUser={activeUser}
            accessToken={auth.session?.access_token ?? null}
          />
        </div>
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
        tasks={activeTasksForCards}
        activeUserId={activeUser.id}
        isParent={isParent}
        onMarkCompleted={actions.markCompleted}
        onApprove={actions.approveTask}
        onReopen={actions.reopenTask}
        onEditTask={(task) => setEditingTaskId(task.id)}
        onSkipToday={isParent ? actions.skipTaskToday : undefined}
        onUnskipToday={isParent ? actions.unskipTaskToday : undefined}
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
          onSkipToday={isParent ? actions.skipTaskToday : undefined}
          onUnskipToday={isParent ? actions.unskipTaskToday : undefined}
        />
      )}

      {!isParent && wishGoalSection}

      {childMember && (
        <StreakGoalsCard
          child={childMember}
          streakGoals={state.streakGoals ?? []}
          tasks={state.tasks}
          isParent={isParent}
          streakPaused={Boolean(stateWithPause.streakPaused)}
          streakPauseReason={stateWithPause.streakPauseReason ?? ""}
          streakPausedUntil={globalPausedUntil ?? ""}
          streakScheduleMode={stateWithPause.streakScheduleMode ?? "daily"}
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
        skippedCount={miaSkippedTodayCount}
        onClose={closeDailyCelebration}
      />

      <CelebrationModal
        open={Boolean(activeStreakCelebration)}
        variant={activeStreakCelebration?.variant ?? "streak_milestone"}
        childName={childMember?.name ?? "Mia"}
        streakTitle={activeStreakCelebration?.streakTitle}
        streakCount={activeStreakCelebration?.streakCount}
        targetDays={activeStreakCelebration?.targetDays}
        rewardText={activeStreakCelebration?.rewardText}
        onClose={closeStreakCelebration}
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