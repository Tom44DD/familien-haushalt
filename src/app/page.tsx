"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ActivityLogList } from "@/components/ActivityLogList";
import { AuthGate } from "@/components/AuthGate";
import { ChoreTemplatesBar } from "@/components/ChoreTemplatesBar";
import { CreateTaskForm } from "@/components/CreateTaskForm";
import { EditTaskModal } from "@/components/EditTaskModal";
import { HouseholdHeader } from "@/components/HouseholdHeader";
import { MemberCards } from "@/components/MemberCards";
import { ParentPinModal } from "@/components/ParentPinModal";
import { RedemptionList } from "@/components/RedemptionList";
import { RewardCatalogBar } from "@/components/RewardCatalogBar";
import { ScreenTimeBar } from "@/components/ScreenTimeBar";
import { TaskList } from "@/components/TaskList";
import { ChoreTemplate } from "@/data/choreTemplates";
import { RewardCatalogItem } from "@/data/rewardCatalog";
import { INITIAL_HOUSEHOLD_STATE } from "@/data/seed";
import { useHouseholdAuth } from "@/hooks/useHouseholdAuth";
import { useHouseholdSync } from "@/hooks/useHouseholdSync";
import { useParentPin } from "@/hooks/useParentPin";
import { appendActivityLog } from "@/lib/activityLog";
import { applyDueChoreResets } from "@/lib/choreReset";
import { mapEmailToMemberId } from "@/lib/householdAuthMap";
import { Cadence, ChoreTask, FamilyMember, RewardType } from "@/types/household";

const emptySubscribe = () => () => {};

export default function HomePage() {
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const auth = useHouseholdAuth();
  const cloudEnabled = auth.supabaseConfigured && Boolean(auth.session);
  const { state, syncStatus, syncError, commitState } = useHouseholdSync(cloudEnabled);

  const [selectedUserId, setSelectedUserId] = useState<string>("mia");
  const [sessionOverrideUserId, setSessionOverrideUserId] = useState<{
    sessionKey: string;
    memberId: string;
  } | null>(null);
  const [filterCadence, setFilterCadence] = useState<Cadence | "all">("all");
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const autoResetSignatureRef = useRef<string | null>(null);

  const sessionKey = auth.session?.user?.id ?? null;

  const members: FamilyMember[] =
    state.members.length > 0 ? state.members : INITIAL_HOUSEHOLD_STATE.members;

  const mappedSessionMemberId = useMemo(() => {
    if (!sessionKey) return null;
    return mapEmailToMemberId(auth.userEmail, members) ?? null;
  }, [sessionKey, auth.userEmail, members]);

  const activeUserId = useMemo(() => {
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
  }, [sessionKey, sessionOverrideUserId, mappedSessionMemberId, selectedUserId]);

  const pin = useParentPin((memberId) => {
    setSelectedUserId(memberId);
    if (sessionKey) {
      setSessionOverrideUserId({ sessionKey, memberId });
    }
  });

  useEffect(() => {
    if (!mounted) return;

    const signature = state.tasks
      .map((t) => `${t.id}:${t.status}:${t.cadence}:${t.updatedAt}`)
      .join("|");

    if (autoResetSignatureRef.current === signature) return;
    autoResetSignatureRef.current = signature;

    const { resetCount } = applyDueChoreResets(state.tasks);
    if (resetCount === 0) return;

    void commitState((prev) => {
      const result = applyDueChoreResets(prev.tasks);
      if (result.resetCount === 0) return prev;
      return {
        ...prev,
        tasks: result.tasks,
        activityLog: appendActivityLog(prev.activityLog, {
          actorId: "system",
          actorName: "System",
          category: "system",
          message: `${result.resetCount} wiederkehrende Aufgabe(n) automatisch zurückgesetzt.`,
        }),
      };
    }).then(() => {
      setResetNotice(`${resetCount} wiederkehrende Aufgabe(n) automatisch zurückgesetzt.`);
    });
  }, [mounted, state.tasks, commitState]);

  const activeUser: FamilyMember = useMemo(
    () =>
      members.find((m) => m.id === activeUserId) ??
      members[0] ??
      INITIAL_HOUSEHOLD_STATE.members[0],
    [members, activeUserId]
  );

  const isParent = activeUser.role === "parent" && pin.parentUnlocked;
  const childMember = members.find((m) => m.role === "child");

  const editingTask = useMemo(
    () => state.tasks.find((t) => t.id === editingTaskId) ?? null,
    [state.tasks, editingTaskId]
  );

  const visibleTasks = useMemo(
    () =>
      state.tasks.filter((t) =>
        filterCadence === "all" ? true : t.cadence === filterCadence
      ),
    [state.tasks, filterCadence]
  );

  function selectMember(memberId: string) {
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
    setEditingTaskId(null);
    setResetNotice(null);
    setSessionOverrideUserId(null);
    pin.lockParentMode();
    setSelectedUserId("mia");
    void auth.handleSignOut();
  }

  function markCompleted(taskId: string) {
    const now = new Date().toISOString();
    void commitState((prev) => {
      const task = prev.tasks.find((t) => t.id === taskId);
      if (!task) return prev;
      return {
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === taskId
            ? { ...t, status: "pending_approval", completedById: activeUser.id, updatedAt: now }
            : t
        ),
        activityLog: appendActivityLog(prev.activityLog, {
          actorId: activeUser.id,
          actorName: activeUser.name,
          category: "task",
          message: `Aufgabe „${task.title}“ als erledigt gemeldet.`,
          timestamp: now,
        }),
      };
    });
  }

  function approveTask(taskId: string) {
    if (!isParent) return;
    const now = new Date().toISOString();
    void commitState((prev) => {
      const task = prev.tasks.find((t) => t.id === taskId);
      if (!task || task.status === "approved") return prev;

      const candidateId =
        task.completedById ?? (task.assigneeId !== "any" ? task.assigneeId : "mia");
      const beneficiary = prev.members.find((m) => m.id === candidateId);
      const canEarnReward = beneficiary?.role === "child";

      return {
        ...prev,
        members: prev.members.map((m) => {
          if (m.role === "parent") {
            return {
              ...m,
              screenTimeBalanceMin: 0,
              moneyBalanceEur: 0,
              streakDays: 0,
            };
          }
          if (!canEarnReward || m.id !== beneficiary.id) return m;
          const addMin =
            task.rewardType === "screen_time_min" || task.rewardType === "both"
              ? task.screenTimeMin
              : 0;
          const addEur =
            task.rewardType === "money_eur" || task.rewardType === "both"
              ? task.moneyEur
              : 0;
          return {
            ...m,
            screenTimeBalanceMin: m.screenTimeBalanceMin + addMin,
            moneyBalanceEur: Number((m.moneyBalanceEur + addEur).toFixed(2)),
            streakDays: m.streakDays + 1,
          };
        }),
        tasks: prev.tasks.map((t) =>
          t.id === taskId
            ? { ...t, status: "approved" as const, approvedById: activeUser.id, updatedAt: now }
            : t
        ),
        activityLog: appendActivityLog(prev.activityLog, {
          actorId: activeUser.id,
          actorName: activeUser.name,
          category: "task",
          message: canEarnReward
            ? `Aufgabe „${task.title}“ freigegeben (Gutschrift an ${beneficiary.name}).`
            : `Aufgabe „${task.title}“ als erledigt freigegeben (ohne Guthaben).`,
          timestamp: now,
        }),
      };
    });
  }

  function reopenTask(taskId: string) {
    if (!isParent) return;
    const now = new Date().toISOString();
    void commitState((prev) => {
      const task = prev.tasks.find((t) => t.id === taskId);
      if (!task) return prev;
      return {
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === taskId
            ? { ...t, status: "open", completedById: undefined, approvedById: undefined, updatedAt: now }
            : t
        ),
        activityLog: appendActivityLog(prev.activityLog, {
          actorId: activeUser.id,
          actorName: activeUser.name,
          category: "task",
          message: `Aufgabe „${task.title}“ neu geöffnet.`,
          timestamp: now,
        }),
      };
    });
  }

  function createTask(input: {
    title: string;
    description: string;
    cadence: Cadence;
    assigneeId: string;
    rewardType: RewardType;
    screenTimeMin: number;
    moneyEur: number;
  }) {
    if (!isParent) return;
    const now = new Date().toISOString();
    const assignee = members.find((m) => m.id === input.assigneeId);
    const isParentAssignee = assignee?.role === "parent";

    const newTask: ChoreTask = {
      id: `t-${Date.now()}`,
      ...input,
      rewardType: isParentAssignee ? "screen_time_min" : input.rewardType,
      screenTimeMin: isParentAssignee ? 0 : input.screenTimeMin,
      moneyEur: isParentAssignee ? 0 : input.moneyEur,
      status: "open",
      updatedAt: now,
    };
    void commitState((prev) => ({
      ...prev,
      tasks: [newTask, ...prev.tasks],
      activityLog: appendActivityLog(prev.activityLog, {
        actorId: activeUser.id,
        actorName: activeUser.name,
        category: "task",
        message: `Aufgabe „${newTask.title}“ angelegt.`,
        timestamp: now,
      }),
    }));
  }

  function applyTemplate(template: ChoreTemplate) {
    if (!isParent) return;
    createTask({
      title: template.title,
      description: template.description,
      cadence: template.cadence,
      assigneeId: template.assigneeId,
      rewardType: template.rewardType,
      screenTimeMin: template.screenTimeMin,
      moneyEur: template.moneyEur,
    });
  }

  function updateTask(
    taskId: string,
    patch: {
      title: string;
      description: string;
      cadence: Cadence;
      assigneeId: string;
      rewardType: RewardType;
      screenTimeMin: number;
      moneyEur: number;
    }
  ) {
    if (!isParent) return;
    const now = new Date().toISOString();
    const assignee = members.find((m) => m.id === patch.assigneeId);
    const isParentAssignee = assignee?.role === "parent";
    const normalizedPatch = {
      ...patch,
      rewardType: isParentAssignee ? ("screen_time_min" as const) : patch.rewardType,
      screenTimeMin: isParentAssignee ? 0 : patch.screenTimeMin,
      moneyEur: isParentAssignee ? 0 : patch.moneyEur,
    };

    void commitState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId ? { ...t, ...normalizedPatch, updatedAt: now } : t
      ),
      activityLog: appendActivityLog(prev.activityLog, {
        actorId: activeUser.id,
        actorName: activeUser.name,
        category: "task",
        message: `Aufgabe „${normalizedPatch.title}“ bearbeitet.`,
        timestamp: now,
      }),
    }));
    setEditingTaskId(null);
  }

  function deleteTask(taskId: string) {
    if (!isParent) return;
    const now = new Date().toISOString();
    void commitState((prev) => {
      const task = prev.tasks.find((t) => t.id === taskId);
      return {
        ...prev,
        tasks: prev.tasks.filter((t) => t.id !== taskId),
        activityLog: appendActivityLog(prev.activityLog, {
          actorId: activeUser.id,
          actorName: activeUser.name,
          category: "task",
          message: `Aufgabe „${task?.title ?? taskId}“ gelöscht.`,
          timestamp: now,
        }),
      };
    });
    setEditingTaskId(null);
  }

  function runManualReset() {
    if (!isParent) return;
    void commitState((prev) => {
      const { tasks: nextTasks, resetCount } = applyDueChoreResets(prev.tasks);
      setResetNotice(
        resetCount > 0
          ? `${resetCount} wiederkehrende Aufgabe(n) zurückgesetzt.`
          : "Keine fälligen Resets vorhanden."
      );
      if (resetCount === 0) return prev;
      return {
        ...prev,
        tasks: nextTasks,
        activityLog: appendActivityLog(prev.activityLog, {
          actorId: activeUser.id,
          actorName: activeUser.name,
          category: "system",
          message: `Manueller Reset: ${resetCount} Aufgabe(n) zurückgesetzt.`,
        }),
      };
    });
  }

  function requestScreenTime(minutes: number) {
    if (!childMember || childMember.screenTimeBalanceMin < minutes) return;
    const now = new Date().toISOString();
    void commitState((prev) => ({
      ...prev,
      members: prev.members.map((m) =>
        m.id === childMember.id
          ? { ...m, screenTimeBalanceMin: m.screenTimeBalanceMin - minutes }
          : m
      ),
      redemptions: [
        {
          id: `r-${Date.now()}`,
          memberId: childMember.id,
          label: `${minutes} Min. Handy-Spielzeit`,
          type: "screen_time_min",
          amount: minutes,
          status: "requested",
          createdAt: now,
        },
        ...prev.redemptions,
      ],
      activityLog: appendActivityLog(prev.activityLog, {
        actorId: childMember.id,
        actorName: childMember.name,
        category: "reward",
        message: `${minutes} Min. Handy-Spielzeit angefragt.`,
        timestamp: now,
      }),
    }));
  }

  function requestReward(item: RewardCatalogItem) {
    if (!childMember) return;
    const canAfford =
      item.type === "screen_time_min"
        ? childMember.screenTimeBalanceMin >= item.amount
        : childMember.moneyBalanceEur >= item.amount;
    if (!canAfford) return;

    const now = new Date().toISOString();
    void commitState((prev) => ({
      ...prev,
      members: prev.members.map((m) => {
        if (m.id !== childMember.id) return m;
        return item.type === "screen_time_min"
          ? { ...m, screenTimeBalanceMin: m.screenTimeBalanceMin - item.amount }
          : {
              ...m,
              moneyBalanceEur: Number((m.moneyBalanceEur - item.amount).toFixed(2)),
            };
      }),
      redemptions: [
        {
          id: `r-${Date.now()}`,
          memberId: childMember.id,
          label: item.label,
          type: item.type,
          amount: item.amount,
          status: "requested",
          createdAt: now,
        },
        ...prev.redemptions,
      ],
      activityLog: appendActivityLog(prev.activityLog, {
        actorId: childMember.id,
        actorName: childMember.name,
        category: "reward",
        message: `Wunsch „${item.label}“ angefragt.`,
        timestamp: now,
      }),
    }));
  }

  function fulfillRedemption(id: string) {
    if (!isParent) return;
    const now = new Date().toISOString();
    void commitState((prev) => {
      const target = prev.redemptions.find((r) => r.id === id);
      if (!target) return prev;
      return {
        ...prev,
        redemptions: prev.redemptions.map((r) =>
          r.id === id ? { ...r, status: "fulfilled" } : r
        ),
        activityLog: appendActivityLog(prev.activityLog, {
          actorId: activeUser.id,
          actorName: activeUser.name,
          category: "reward",
          message: `Einlösung „${target.label}“ ausgezahlt.`,
          timestamp: now,
        }),
      };
    });
  }

  function rejectRedemption(id: string, reason: string) {
    if (!isParent) return;
    const now = new Date().toISOString();
    void commitState((prev) => {
      const target = prev.redemptions.find((r) => r.id === id);
      if (!target || target.status !== "requested") return prev;

      return {
        ...prev,
        members: prev.members.map((m) => {
          if (m.id !== target.memberId) return m;
          return target.type === "screen_time_min"
            ? { ...m, screenTimeBalanceMin: m.screenTimeBalanceMin + target.amount }
            : {
                ...m,
                moneyBalanceEur: Number((m.moneyBalanceEur + target.amount).toFixed(2)),
              };
        }),
        redemptions: prev.redemptions.map((r) =>
          r.id === id
            ? { ...r, status: "rejected", rejectionReason: reason }
            : r
        ),
        activityLog: appendActivityLog(prev.activityLog, {
          actorId: activeUser.id,
          actorName: activeUser.name,
          category: "reward",
          message: `Einlösung „${target.label}“ abgelehnt (${reason}).`,
          timestamp: now,
        }),
      };
    });
  }

  function resetDemo() {
    if (!isParent) return;
    void commitState(() => ({
      ...INITIAL_HOUSEHOLD_STATE,
      members: INITIAL_HOUSEHOLD_STATE.members.map((m) =>
        m.role === "parent"
          ? { ...m, screenTimeBalanceMin: 0, moneyBalanceEur: 0, streakDays: 0 }
          : m
      ),
      activityLog: appendActivityLog([], {
        actorId: activeUser.id,
        actorName: activeUser.name,
        category: "system",
        message: "Demo-Daten wurden zurückgesetzt.",
      }),
    }));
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

  return (
    <main className="mx-auto max-w-4xl space-y-6 px-4 py-6">
      <HouseholdHeader
        members={members}
        activeUserId={activeUser.id}
        parentUnlocked={pin.parentUnlocked}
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

      <MemberCards members={members} />

      {childMember && (
        <ScreenTimeBar child={childMember} onRequest={requestScreenTime} />
      )}

      {childMember && (
        <RewardCatalogBar child={childMember} onRequestReward={requestReward} />
      )}

      <TaskList
        tasks={visibleTasks}
        members={members}
        filterCadence={filterCadence}
        isParent={isParent}
        onFilterChange={setFilterCadence}
        onMarkCompleted={markCompleted}
        onApprove={approveTask}
        onReopen={reopenTask}
        onEditTask={(task) => setEditingTaskId(task.id)}
      />

      <RedemptionList
        redemptions={state.redemptions}
        isParent={isParent}
        onFulfill={fulfillRedemption}
        onReject={rejectRedemption}
      />

      <ActivityLogList entries={state.activityLog ?? []} />

      {isParent && (
        <ChoreTemplatesBar
          members={members}
          onApplyTemplate={applyTemplate}
        />
      )}

      {isParent && <CreateTaskForm onCreate={createTask} />}

      {isParent && (
        <footer className="flex flex-wrap items-center justify-end gap-4 pt-2">
          <button
            type="button"
            onClick={runManualReset}
            className="text-xs text-slate-400 underline hover:text-slate-200"
          >
            Fällige Resets prüfen
          </button>
          <button
            type="button"
            onClick={resetDemo}
            className="text-xs text-slate-500 underline hover:text-slate-300"
          >
            Demo-Daten zurücksetzen
          </button>
        </footer>
      )}

      {isParent && editingTask && (
        <EditTaskModal
          key={editingTask.id}
          task={editingTask}
          members={members}
          onSave={updateTask}
          onDelete={deleteTask}
          onClose={() => setEditingTaskId(null)}
        />
      )}

      {pin.pinModalMode && (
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