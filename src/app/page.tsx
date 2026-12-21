"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AuthGate } from "@/components/AuthGate";
import { ChoreTemplatesBar } from "@/components/ChoreTemplatesBar";
import { CreateTaskForm } from "@/components/CreateTaskForm";
import { EditTaskModal } from "@/components/EditTaskModal";
import { HouseholdHeader } from "@/components/HouseholdHeader";
import { MemberCards } from "@/components/MemberCards";
import { ParentPinModal } from "@/components/ParentPinModal";
import { RedemptionList } from "@/components/RedemptionList";
import { ScreenTimeBar } from "@/components/ScreenTimeBar";
import { TaskList } from "@/components/TaskList";
import { ChoreTemplate } from "@/data/choreTemplates";
import { INITIAL_HOUSEHOLD_STATE } from "@/data/seed";
import { useHouseholdAuth } from "@/hooks/useHouseholdAuth";
import { useHouseholdSync } from "@/hooks/useHouseholdSync";
import { useParentPin } from "@/hooks/useParentPin";
import { applyDueChoreResets } from "@/lib/choreReset";
import { mapEmailToMemberId } from "@/lib/householdAuthMap";
import { Cadence, ChoreTask, RewardType } from "@/types/household";

export default function HomePage() {
  const [mounted, setMounted] = useState(false);
  const auth = useHouseholdAuth();
  const cloudEnabled = auth.supabaseConfigured && Boolean(auth.session);
  const { state, syncStatus, syncError, commitState } = useHouseholdSync(cloudEnabled);

  const [activeUserId, setActiveUserId] = useState<string>("mia");
  const [filterCadence, setFilterCadence] = useState<Cadence | "all">("all");
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const matchedSessionKeyRef = useRef<string | null>(null);
  const autoResetSignatureRef = useRef<string | null>(null);

  const pin = useParentPin((memberId) => setActiveUserId(memberId));

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const sessionKey = auth.session?.user?.id ?? null;
    if (!sessionKey) {
      matchedSessionKeyRef.current = null;
      return;
    }
    if (matchedSessionKeyRef.current === sessionKey) return;

    const mappedId = mapEmailToMemberId(auth.userEmail, state.members);
    if (mappedId) {
      matchedSessionKeyRef.current = sessionKey;
      setActiveUserId(mappedId);
    }
  }, [auth.session?.user?.id, auth.userEmail, state.members]);

  useEffect(() => {
    if (!mounted) return;

    const signature = state.tasks
      .map((t) => `${t.id}:${t.status}:${t.cadence}:${t.updatedAt}`)
      .join("|");

    if (autoResetSignatureRef.current === signature) return;
    autoResetSignatureRef.current = signature;

    const { resetCount } = applyDueChoreResets(state.tasks);
    if (resetCount > 0) {
      setResetNotice(`${resetCount} wiederkehrende Aufgabe(n) automatisch zurückgesetzt.`);
      void commitState((prev) => {
        const result = applyDueChoreResets(prev.tasks);
        return result.resetCount > 0 ? { ...prev, tasks: result.tasks } : prev;
      });
    }
  }, [mounted, state.tasks, commitState]);

  const activeUser = useMemo(
    () => state.members.find((m) => m.id === activeUserId) ?? state.members[0],
    [state.members, activeUserId]
  );

  const isParent = activeUser?.role === "parent" && pin.parentUnlocked;
  const childMember = state.members.find((m) => m.role === "child");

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
    const target = state.members.find((m) => m.id === memberId);
    if (!target) return;

    if (target.role === "child" || pin.parentUnlocked) {
      setActiveUserId(memberId);
      return;
    }

    pin.openPinForMember(memberId);
  }

  function handleSignOut() {
    matchedSessionKeyRef.current = null;
    autoResetSignatureRef.current = null;
    setEditingTaskId(null);
    setResetNotice(null);
    pin.lockParentMode();
    setActiveUserId("mia");
    void auth.handleSignOut();
  }

  function markCompleted(taskId: string) {
    const now = new Date().toISOString();
    void commitState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId
          ? { ...t, status: "pending_approval", completedById: activeUser.id, updatedAt: now }
          : t
      ),
    }));
  }

  function approveTask(taskId: string) {
    if (!isParent) return;
    const now = new Date().toISOString();
    void commitState((prev) => {
      const task = prev.tasks.find((t) => t.id === taskId);
      if (!task || task.status === "approved") return prev;

      const beneficiaryId =
        task.completedById ?? (task.assigneeId !== "any" ? task.assigneeId : "mia");

      return {
        ...prev,
        members: prev.members.map((m) => {
          if (m.id !== beneficiaryId) return m;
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
            streakDays: m.role === "child" ? m.streakDays + 1 : m.streakDays,
          };
        }),
        tasks: prev.tasks.map((t) =>
          t.id === taskId
            ? { ...t, status: "approved" as const, approvedById: activeUser.id, updatedAt: now }
            : t
        ),
      };
    });
  }

  function reopenTask(taskId: string) {
    if (!isParent) return;
    const now = new Date().toISOString();
    void commitState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId
          ? { ...t, status: "open", completedById: undefined, approvedById: undefined, updatedAt: now }
          : t
      ),
    }));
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
    const newTask: ChoreTask = {
      id: `t-${Date.now()}`,
      ...input,
      status: "open",
      updatedAt: new Date().toISOString(),
    };
    void commitState((prev) => ({ ...prev, tasks: [newTask, ...prev.tasks] }));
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
    void commitState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, ...patch, updatedAt: now } : t)),
    }));
    setEditingTaskId(null);
  }

  function deleteTask(taskId: string) {
    if (!isParent) return;
    void commitState((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => t.id !== taskId),
    }));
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
      return resetCount > 0 ? { ...prev, tasks: nextTasks } : prev;
    });
  }

  function requestScreenTime(minutes: number) {
    if (!childMember || childMember.screenTimeBalanceMin < minutes) return;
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
          createdAt: new Date().toISOString(),
        },
        ...prev.redemptions,
      ],
    }));
  }

  function fulfillRedemption(id: string) {
    if (!isParent) return;
    void commitState((prev) => ({
      ...prev,
      redemptions: prev.redemptions.map((r) =>
        r.id === id ? { ...r, status: "fulfilled" } : r
      ),
    }));
  }

  function resetDemo() {
    if (!isParent) return;
    void commitState(() => INITIAL_HOUSEHOLD_STATE);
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
        members={state.members}
        activeUserId={activeUser.id}
        parentUnlocked={pin.parentUnlocked}
        showSignOut={Boolean(auth.session)}
        syncStatus={syncStatus}
        syncError={syncError}
        onSelectMember={selectMember}
        onLockParent={() => {
          pin.lockParentMode();
          setActiveUserId("mia");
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

      <MemberCards members={state.members} />

      {childMember && (
        <ScreenTimeBar child={childMember} onRequest={requestScreenTime} />
      )}

      <TaskList
        tasks={visibleTasks}
        members={state.members}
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
      />

      {isParent && (
        <ChoreTemplatesBar
          members={state.members}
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
          task={editingTask}
          members={state.members}
          onSave={updateTask}
          onDelete={deleteTask}
          onClose={() => setEditingTaskId(null)}
        />
      )}

      {pin.pinModalMode && (
        <ParentPinModal
          mode={pin.pinModalMode}
          pinInput={pin.pinInput}
          pinError={pin.pinError}
          onPinChange={pin.setPinInput}
          onSubmit={pin.submitPin}
          onResetPin={pin.resetPinToSetup}
          onClose={pin.closePinModal}
        />
      )}
    </main>
  );
}