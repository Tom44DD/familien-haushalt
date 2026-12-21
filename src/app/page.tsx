"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AuthGate } from "@/components/AuthGate";
import { CreateTaskForm } from "@/components/CreateTaskForm";
import { HouseholdHeader } from "@/components/HouseholdHeader";
import { MemberCards } from "@/components/MemberCards";
import { ParentPinModal } from "@/components/ParentPinModal";
import { RedemptionList } from "@/components/RedemptionList";
import { ScreenTimeBar } from "@/components/ScreenTimeBar";
import { TaskList } from "@/components/TaskList";
import { INITIAL_HOUSEHOLD_STATE } from "@/data/seed";
import { useHouseholdAuth } from "@/hooks/useHouseholdAuth";
import { useHouseholdSync } from "@/hooks/useHouseholdSync";
import { useParentPin } from "@/hooks/useParentPin";
import { Cadence, ChoreTask, HouseholdState, RewardType } from "@/types/household";

const EMAIL_TO_MEMBER_ID: Record<string, string> = {
  // Exakte Supabase-Login-E-Mails in Kleinschreibung eintragen, z. B.:
  // "deine-adresse@example.com": "tom",
  // "romina-adresse@example.com": "romina",
};

function mapEmailToMemberId(
  email: string | null,
  members: HouseholdState["members"]
): string | null {
  if (!email) return null;
  const normalized = email.trim().toLowerCase();

  const mapped = EMAIL_TO_MEMBER_ID[normalized];
  if (mapped && members.some((m) => m.id === mapped)) {
    return mapped;
  }

  const localPart = normalized.split("@")[0] ?? "";
  if (localPart.includes("tom") && members.some((m) => m.id === "tom")) {
    return "tom";
  }
  if (localPart.includes("romina") && members.some((m) => m.id === "romina")) {
    return "romina";
  }
  if (localPart.includes("mia") && members.some((m) => m.id === "mia")) {
    return "mia";
  }
  return null;
}

export default function HomePage() {
  const auth = useHouseholdAuth();
  const cloudEnabled = auth.supabaseConfigured && Boolean(auth.session);
  const { state, syncStatus, syncError, commitState } = useHouseholdSync(cloudEnabled);

  const [activeUserId, setActiveUserId] = useState<string>("mia");
  const [filterCadence, setFilterCadence] = useState<Cadence | "all">("all");
  const matchedSessionKeyRef = useRef<string | null>(null);

  const pin = useParentPin((memberId) => setActiveUserId(memberId));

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

  const activeUser = useMemo(
    () => state.members.find((m) => m.id === activeUserId) ?? state.members[0],
    [state.members, activeUserId]
  );

  const isParent = activeUser?.role === "parent" && pin.parentUnlocked;
  const childMember = state.members.find((m) => m.role === "child");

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

  if (!auth.authReady) {
    return (
      <main className="mx-auto flex min-h-[60vh] max-w-md items-center justify-center px-4">
        <p className="text-sm text-slate-400">Anmeldung wird geprüft...</p>
      </main>
    );
  }

  if (auth.supabaseConfigured && !auth.session) {
    return (
      <AuthGate
        email={auth.loginEmail}
        password={auth.loginPassword}
        error={auth.loginError}
        loading={auth.loginLoading}
        onEmailChange={auth.setLoginEmail}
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
      />

      <RedemptionList
        redemptions={state.redemptions}
        isParent={isParent}
        onFulfill={fulfillRedemption}
      />

      {isParent && <CreateTaskForm onCreate={createTask} />}

      {isParent && (
        <footer className="flex justify-end pt-2">
          <button
            type="button"
            onClick={resetDemo}
            className="text-xs text-slate-500 underline hover:text-slate-300"
          >
            Demo-Daten zurücksetzen
          </button>
        </footer>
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