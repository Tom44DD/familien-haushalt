"use client";

import { useMemo, useState } from "react";
import type {
  ChoreTask,
  FamilyMember,
  RewardType,
  StreakGoal,
  StreakScheduleMode,
} from "@/types/household";
import {
  formatDateDe,
  getBerlinTodayKey,
  isPauseActive,
  type StreakGoalWithMilestones,
  type StreakMilestoneReward,
  type StreakRewardType,
} from "@/lib/streakPause";
import { StreakPauseModal } from "@/components/StreakPauseModal";

export type { StreakMilestoneReward };

type PauseTarget =
  | { kind: "global" }
  | { kind: "goal"; goal: StreakGoalWithMilestones };

interface StreakGoalsCardProps {
  child: FamilyMember;
  streakGoals: StreakGoal[];
  tasks: ChoreTask[];
  isParent: boolean;
  streakPaused?: boolean;
  streakPauseReason?: string;
  streakPausedUntil?: string;
  streakScheduleMode?: StreakScheduleMode;
  onToggleGlobalPause?: (
    paused: boolean,
    reason?: string,
    pausedUntil?: string
  ) => void;
  onChangeGlobalScheduleMode?: (mode: StreakScheduleMode) => void;
  onSaveGoal: (
    goal: Omit<StreakGoal, "id"> & {
      id?: string;
      rewardType: StreakRewardType;
      milestones?: number[];
      claimedMilestones?: number[];
      milestoneRewards?: Record<number, StreakMilestoneReward>;
      scheduleMode?: StreakScheduleMode;
      paused?: boolean;
      pauseReason?: string;
      pausedAt?: string;
      pausedUntil?: string;
    }
  ) => void;
  onDeleteGoal: (goalId: string) => void;
  onClaimBonus: (goalId: string) => void | Promise<void>;
  onClaimMilestone?: (goalId: string, milestoneDays: number) => void | Promise<void>;
}

const DEFAULT_MILESTONES = [7, 14, 30];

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

function formatBonus(rewardType: RewardType, amount: number): string {
  if (rewardType === "money_eur") {
    return new Intl.NumberFormat("de-DE", {
      style: "currency",
      currency: "EUR",
    }).format(amount);
  }
  return `${Math.round(amount)} Min.`;
}

function parseMilestonesInput(raw: string, fallbackTarget: number): number[] {
  const parsed = raw
    .split(",")
    .map((part) => Math.round(Number(part.trim())))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 365);

  const unique = Array.from(new Set([...parsed, fallbackTarget])).sort(
    (a, b) => a - b
  );
  return unique.length > 0 ? unique : DEFAULT_MILESTONES;
}

function getMilestoneReward(
  goal: StreakGoalWithMilestones,
  days: number
): StreakMilestoneReward {
  const explicit = goal.milestoneRewards?.[days];
  if (explicit && Number(explicit.rewardAmount) > 0) {
    const rewardType = normalizeStreakRewardType(explicit.rewardType);
    return {
      rewardType,
      rewardAmount:
        rewardType === "money_eur"
          ? Number(Number(explicit.rewardAmount).toFixed(2))
          : Math.round(Number(explicit.rewardAmount)),
    };
  }
  const factor = days >= 30 ? 3 : days >= 14 ? 2 : 1;
  return {
    rewardType: goal.rewardType,
    rewardAmount:
      goal.rewardType === "money_eur"
        ? Number((goal.rewardAmount * factor).toFixed(2))
        : Math.round(goal.rewardAmount * factor),
  };
}

function normalizeTitleKey(title: string): string {
  return title.trim().toLowerCase();
}

export function StreakGoalsCard({
  child,
  streakGoals,
  tasks,
  isParent,
  streakPaused = false,
  streakPauseReason = "",
  streakPausedUntil = "",
  streakScheduleMode = "daily",
  onToggleGlobalPause,
  onChangeGlobalScheduleMode,
  onSaveGoal,
  onDeleteGoal,
  onClaimBonus,
  onClaimMilestone,
}: StreakGoalsCardProps) {
  const todayKey = getBerlinTodayKey();
  const normalizedGlobalMode = normalizeScheduleMode(streakScheduleMode);
  const globalPauseActive = isPauseActive(
    streakPaused,
    streakPausedUntil,
    todayKey
  );

  const [editingGoal, setEditingGoal] = useState<StreakGoalWithMilestones | null>(
    null
  );
  const [milestonesText, setMilestonesText] = useState<string>("7, 14, 30");
  const [draftRewards, setDraftRewards] = useState<
    Record<number, StreakMilestoneReward>
  >({});
  const [creating, setCreating] = useState(false);
  const [pauseTarget, setPauseTarget] = useState<PauseTarget | null>(null);
  const [claimingKey, setClaimingKey] = useState<string | null>(null);
  const [claimFeedback, setClaimFeedback] = useState<string | null>(null);

  const taskById = useMemo(() => {
    const map = new Map<string, ChoreTask>();
    for (const t of tasks) {
      map.set(t.id, t);
    }
    return map;
  }, [tasks]);

  const taskByTitle = useMemo(() => {
    const map = new Map<string, ChoreTask>();
    for (const t of tasks) {
      const key = normalizeTitleKey(t.title);
      const existing = map.get(key);
      if (
        !existing ||
        (!existing.streak?.enabled && t.streak?.enabled) ||
        (t.streak?.count ?? 0) > (existing.streak?.count ?? 0)
      ) {
        map.set(key, t);
      }
    }
    return map;
  }, [tasks]);

  const selectableTasks = useMemo(() => {
    const currentTaskId = editingGoal?.taskId;
    return tasks.filter(
      (t) => t.streak?.enabled || (currentTaskId && t.id === currentTaskId)
    );
  }, [tasks, editingGoal?.taskId]);

  const goals = useMemo<StreakGoalWithMilestones[]>(
    () =>
      streakGoals.map((g) => ({
        ...g,
        rewardType: normalizeStreakRewardType(g.rewardType),
        scheduleMode: normalizeScheduleMode(
          g.scheduleMode ?? normalizedGlobalMode
        ),
      })),
    [streakGoals, normalizedGlobalMode]
  );

  const draftMilestones = useMemo(() => {
    if (!editingGoal) return DEFAULT_MILESTONES;
    return parseMilestonesInput(milestonesText, editingGoal.targetDays || 7);
  }, [editingGoal, milestonesText]);

  async function triggerClaim(
    key: string,
    fn?: () => void | Promise<void>
  ) {
    if (!fn || claimingKey) return;
    setClaimingKey(key);
    setClaimFeedback(null);
    try {
      await fn();
      setClaimFeedback("Bonus wird verbucht…");
    } catch (err) {
      setClaimFeedback(
        err instanceof Error
          ? err.message
          : "Bonus konnte nicht abgeholt werden."
      );
    } finally {
      window.setTimeout(() => setClaimingKey(null), 400);
    }
  }

  function buildRewardMap(
    daysList: number[],
    baseType: StreakRewardType,
    baseAmount: number,
    existing?: Record<number, StreakMilestoneReward>
  ): Record<number, StreakMilestoneReward> {
    const map: Record<number, StreakMilestoneReward> = {};
    for (const days of daysList) {
      const prev = existing?.[days];
      if (prev && Number(prev.rewardAmount) > 0) {
        map[days] = {
          rewardType: normalizeStreakRewardType(prev.rewardType),
          rewardAmount: Number(prev.rewardAmount),
        };
      } else {
        const factor = days >= 30 ? 3 : days >= 14 ? 2 : 1;
        map[days] = {
          rewardType: baseType,
          rewardAmount:
            baseType === "money_eur"
              ? Number((baseAmount * factor).toFixed(2))
              : Math.round(baseAmount * factor),
        };
      }
    }
    return map;
  }

  function openNewGoal() {
    setCreating(true);
    setMilestonesText("7, 14, 30");
    const initial: StreakGoalWithMilestones = {
      id: "",
      title: "",
      targetDays: 7,
      taskId: undefined,
      rewardType: "screen_time_min",
      rewardAmount: 15,
      active: true,
      milestones: DEFAULT_MILESTONES,
      claimedMilestones: [],
      scheduleMode: normalizedGlobalMode,
      paused: false,
      pauseReason: "",
      pausedUntil: "",
    };
    setEditingGoal(initial);
    setDraftRewards(
      buildRewardMap(DEFAULT_MILESTONES, "screen_time_min", 15)
    );
  }

  function openEditGoal(goal: StreakGoalWithMilestones) {
    setCreating(false);
    const ms =
      goal.milestones && goal.milestones.length > 0
        ? goal.milestones
        : DEFAULT_MILESTONES;
    const baseType = normalizeStreakRewardType(goal.rewardType);
    setMilestonesText(ms.join(", "));
    setEditingGoal({
      ...goal,
      rewardType: baseType,
      milestones: ms,
      scheduleMode: normalizeScheduleMode(
        goal.scheduleMode ?? normalizedGlobalMode
      ),
      paused: Boolean(goal.paused),
      pauseReason: goal.pauseReason ?? "",
      pausedUntil: goal.pausedUntil ?? "",
    });
    setDraftRewards(
      buildRewardMap(ms, baseType, goal.rewardAmount, goal.milestoneRewards)
    );
  }

  function handleSave() {
    if (!editingGoal) return;
    const title = editingGoal.title.trim();
    if (!title) return;

    const targetDays = Math.max(
      1,
      Math.round(Number(editingGoal.targetDays) || 7)
    );
    const rewardType = normalizeStreakRewardType(editingGoal.rewardType);
    const rewardAmount =
      rewardType === "money_eur"
        ? Math.max(0.5, Number(Number(editingGoal.rewardAmount).toFixed(2)))
        : Math.max(1, Math.round(Number(editingGoal.rewardAmount) || 15));

    const milestones = parseMilestonesInput(milestonesText, targetDays);
    const milestoneRewards = buildRewardMap(
      milestones,
      rewardType,
      rewardAmount,
      draftRewards
    );
    const scheduleMode = normalizeScheduleMode(editingGoal.scheduleMode);
    const isPaused = Boolean(editingGoal.paused);
    const cleanedUntil = isPaused
      ? editingGoal.pausedUntil?.trim() || undefined
      : undefined;

    onSaveGoal({
      id: creating ? undefined : editingGoal.id || undefined,
      title,
      targetDays,
      taskId: editingGoal.taskId || undefined,
      rewardType,
      rewardAmount,
      active: editingGoal.active ?? true,
      claimedAt: editingGoal.claimedAt,
      milestones,
      claimedMilestones: editingGoal.claimedMilestones ?? [],
      milestoneRewards,
      scheduleMode,
      paused: isPaused,
      pauseReason: isPaused
        ? editingGoal.pauseReason?.trim() || "Pausiert"
        : undefined,
      pausedAt: isPaused
        ? editingGoal.pausedAt ?? new Date().toISOString()
        : undefined,
      pausedUntil: cleanedUntil,
    });
    setEditingGoal(null);
    setCreating(false);
  }

  function handleGlobalPauseButtonClick() {
    if (!onToggleGlobalPause) return;
    if (globalPauseActive) {
      onToggleGlobalPause(false, undefined, undefined);
      return;
    }
    setPauseTarget({ kind: "global" });
  }

  function handleToggleGoalPause(goal: StreakGoalWithMilestones) {
    const goalPauseActive = isPauseActive(goal.paused, goal.pausedUntil, todayKey);
    if (goalPauseActive) {
      onSaveGoal({
        id: goal.id,
        title: goal.title,
        targetDays: goal.targetDays,
        taskId: goal.taskId,
        rewardType: goal.rewardType,
        rewardAmount: goal.rewardAmount,
        active: goal.active,
        claimedAt: goal.claimedAt,
        milestones: goal.milestones,
        claimedMilestones: goal.claimedMilestones,
        milestoneRewards: goal.milestoneRewards,
        scheduleMode: normalizeScheduleMode(
          goal.scheduleMode ?? normalizedGlobalMode
        ),
        paused: false,
        pauseReason: undefined,
        pausedAt: undefined,
        pausedUntil: undefined,
      });
      return;
    }
    setPauseTarget({ kind: "goal", goal });
  }

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-slate-100">
              Streak-Ziele für {child.name}
            </h2>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                normalizedGlobalMode === "weekdays"
                  ? "bg-sky-500/15 text-sky-300"
                  : "bg-slate-800 text-slate-300"
              }`}
            >
              {normalizedGlobalMode === "weekdays"
                ? "Mo–Fr (Wochenende frei)"
                : "Täglich (Mo–So)"}
            </span>
            {globalPauseActive && (
              <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                Pausiert
                {streakPauseReason ? `: ${streakPauseReason}` : ""}
                {streakPausedUntil
                  ? ` (bis ${formatDateDe(streakPausedUntil)})`
                  : ""}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400">
            Individuelle Boni pro Meilenstein – nach dem letzten Zyklus startet automatisch ein neuer Lauf.
          </p>
        </div>

        {isParent && (
          <div className="flex flex-wrap items-center gap-1.5">
            {onChangeGlobalScheduleMode && (
              <select
                aria-label="Globaler Streak-Rhythmus"
                value={normalizedGlobalMode}
                onChange={(e) =>
                  onChangeGlobalScheduleMode(normalizeScheduleMode(e.target.value))
                }
                className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-200"
              >
                <option value="daily">Täglich</option>
                <option value="weekdays">Mo–Fr</option>
              </select>
            )}

            {onToggleGlobalPause && (
              <button
                type="button"
                onClick={handleGlobalPauseButtonClick}
                className={`rounded border px-2.5 py-1.5 text-xs font-medium ${
                  globalPauseActive
                    ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                    : "border-amber-500/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                }`}
              >
                {globalPauseActive
                  ? "Alle Streaks fortsetzen"
                  : "Alle Streaks pausieren"}
              </button>
            )}

            <button
              type="button"
              onClick={openNewGoal}
              className="rounded border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
            >
              + Ziel anlegen
            </button>
          </div>
        )}
      </div>

      {globalPauseActive && (
        <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          Alle Streaks sind aktuell pausiert
          {streakPauseReason ? ` (${streakPauseReason})` : ""}
          {streakPausedUntil ? ` bis ${formatDateDe(streakPausedUntil)}` : ""}.
          Verpasste Tage führen nicht zum Reset.
        </div>
      )}

      {claimFeedback && (
        <div className="mt-3 rounded-lg border border-sky-500/35 bg-sky-500/10 px-3 py-2 text-xs text-sky-200">
          {claimFeedback}
        </div>
      )}

      {goals.length === 0 ? (
        <p className="mt-3 text-xs text-slate-400">
          Noch keine Streak-Ziele aktiv. Übernimm eine Vorlage mit Streak aus dem Katalog oder lege ein Ziel an.
        </p>
      ) : (
        <div className="mt-3 space-y-2.5">
          {goals.map((goal) => {
            const linkedTask =
              (goal.taskId ? taskById.get(goal.taskId) : undefined) ??
              taskByTitle.get(normalizeTitleKey(goal.title));

            const taskStreakCount =
              linkedTask?.streak &&
              (linkedTask.streak.enabled ||
                Number(linkedTask.streak.count) > 0 ||
                Boolean(linkedTask.streak.lastApprovedDate))
                ? Math.max(0, Math.round(Number(linkedTask.streak.count) || 0))
                : undefined;

            const goalOwnCount =
              typeof goal.currentCount === "number"
                ? Math.max(0, Math.round(goal.currentCount))
                : typeof goal.streakDays === "number"
                  ? Math.max(0, Math.round(goal.streakDays))
                  : undefined;

            const currentCount =
              taskStreakCount ?? goalOwnCount ?? Math.max(0, Number(child.streakDays) || 0);

            const goalMode = normalizeScheduleMode(
              goal.scheduleMode ?? normalizedGlobalMode
            );
            const goalPauseActive = isPauseActive(
              goal.paused,
              goal.pausedUntil,
              todayKey
            );
            const isGoalPaused = Boolean(globalPauseActive || goalPauseActive);

            const milestones = Array.from(
              new Set([
                ...(goal.milestones && goal.milestones.length > 0
                  ? goal.milestones
                  : DEFAULT_MILESTONES),
                goal.targetDays,
              ])
            ).sort((a, b) => a - b);

            const claimedSet = new Set(goal.claimedMilestones ?? []);
            const maxMilestone = milestones[milestones.length - 1] ?? goal.targetDays;
            const progressPct = Math.min(
              100,
              Math.round((currentCount / Math.max(1, maxMilestone)) * 100)
            );
            const canClaimBase = !goal.claimedAt && currentCount >= goal.targetDays;
            const baseClaimKey = `base-${goal.id}`;

            return (
              <div
                key={goal.id}
                className="rounded-lg border border-slate-800 bg-slate-950/70 p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-slate-100">
                        {goal.title}
                      </span>
                      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] text-amber-300">
                        {currentCount} / {goal.targetDays} Tage
                      </span>
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-300">
                        Basis: {formatBonus(goal.rewardType, goal.rewardAmount)}
                      </span>
                      <span className="rounded bg-slate-800/80 px-1.5 py-0.5 text-[11px] text-sky-300">
                        {goalMode === "weekdays" ? "Mo–Fr" : "Täglich"}
                      </span>
                      {goalPauseActive && (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[11px] text-amber-300">
                          Pause
                          {goal.pauseReason ? `: ${goal.pauseReason}` : ""}
                          {goal.pausedUntil
                            ? ` bis ${formatDateDe(goal.pausedUntil)}`
                            : ""}
                        </span>
                      )}
                    </div>
                    {linkedTask && (
                      <p className="text-[11px] text-slate-500">
                        Verknüpft mit: {linkedTask.title}
                      </p>
                    )}
                    {isGoalPaused && !globalPauseActive && (
                      <p className="text-[11px] text-amber-300/90">
                        Ziel pausiert – kein Reset bei Abwesenheit.
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {canClaimBase && (
                      <button
                        type="button"
                        disabled={claimingKey === baseClaimKey}
                        onClick={() =>
                          void triggerClaim(baseClaimKey, () =>
                            onClaimBonus(goal.id)
                          )
                        }
                        className="touch-manipulation rounded bg-emerald-500 px-2.5 py-1 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                      >
                        {claimingKey === baseClaimKey
                          ? "Wird geholt…"
                          : "Bonus holen"}
                      </button>
                    )}
                    {isParent && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleToggleGoalPause(goal)}
                          className={`rounded border px-2 py-1 text-xs ${
                            goalPauseActive
                              ? "border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/15"
                              : "border-amber-500/40 text-amber-200 hover:bg-amber-500/15"
                          }`}
                        >
                          {goalPauseActive ? "Fortsetzen" : "Pausieren"}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditGoal(goal)}
                          className="rounded border border-slate-700 px-2 py-1 text-xs text-slate-200 hover:bg-slate-800"
                        >
                          Bearbeiten
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteGoal(goal.id)}
                          className="rounded border border-rose-500/40 px-2 py-1 text-xs text-rose-300 hover:bg-rose-500/15"
                        >
                          Löschen
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-emerald-400 transition-all"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  {milestones.map((days) => {
                    const isClaimed = claimedSet.has(days);
                    const isReached = currentCount >= days;
                    const reward = getMilestoneReward(goal, days);
                    const amountLabel = formatBonus(
                      reward.rewardType,
                      reward.rewardAmount
                    );

                    if (isClaimed) {
                      return (
                        <span
                          key={days}
                          className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] text-emerald-300"
                        >
                          {days}d ✓
                        </span>
                      );
                    }

                    const canClaimMilestone =
                      isReached && !isGoalPaused && Boolean(onClaimMilestone);
                    if (canClaimMilestone) {
                      const msClaimKey = `ms-${goal.id}-${days}`;
                      return (
                        <button
                          key={days}
                          type="button"
                          disabled={claimingKey === msClaimKey}
                          onClick={() =>
                            void triggerClaim(msClaimKey, () =>
                              onClaimMilestone?.(goal.id, days)
                            )
                          }
                          className="touch-manipulation rounded bg-amber-500 px-2 py-0.5 text-[11px] font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                        >
                          {claimingKey === msClaimKey
                            ? "…"
                            : `${days}d holen (${amountLabel})`}
                        </button>
                      );
                    }

                    return (
                      <span
                        key={days}
                        className={`rounded border px-2 py-0.5 text-[11px] ${
                          isReached
                            ? "border-amber-500/40 bg-amber-500/10 text-amber-200"
                            : "border-slate-800 bg-slate-900 text-slate-400"
                        }`}
                      >
                        {days}d ({amountLabel})
                      </span>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {isParent && pauseTarget && (
        <StreakPauseModal
          key={
            pauseTarget.kind === "goal"
              ? `goal-${pauseTarget.goal.id}`
              : "global"
          }
          open={true}
          title={
            pauseTarget.kind === "goal"
              ? `„${pauseTarget.goal.title}“ pausieren`
              : "Alle Streaks pausieren"
          }
          description={
            pauseTarget.kind === "goal"
              ? "Während der Pause wird das Ziel nicht zurückgesetzt und blockiert den Daily-Push nicht."
              : `Solange die Pause aktiv ist, werden die Streaks von ${child.name} bei Abwesenheit nicht zurückgesetzt.`
          }
          initialReason={
            pauseTarget.kind === "goal"
              ? pauseTarget.goal.pauseReason || "Urlaub"
              : streakPauseReason || "Urlaub"
          }
          initialUntil={
            pauseTarget.kind === "goal"
              ? pauseTarget.goal.pausedUntil || ""
              : streakPausedUntil || ""
          }
          onClose={() => setPauseTarget(null)}
          onConfirm={(reason, pausedUntil) => {
            if (pauseTarget.kind === "global") {
              onToggleGlobalPause?.(true, reason, pausedUntil);
            } else {
              const goal = pauseTarget.goal;
              onSaveGoal({
                id: goal.id,
                title: goal.title,
                targetDays: goal.targetDays,
                taskId: goal.taskId,
                rewardType: goal.rewardType,
                rewardAmount: goal.rewardAmount,
                active: goal.active,
                claimedAt: goal.claimedAt,
                milestones: goal.milestones,
                claimedMilestones: goal.claimedMilestones,
                milestoneRewards: goal.milestoneRewards,
                scheduleMode: normalizeScheduleMode(
                  goal.scheduleMode ?? normalizedGlobalMode
                ),
                paused: true,
                pauseReason: reason,
                pausedAt: goal.pausedAt ?? new Date().toISOString(),
                pausedUntil,
              });
            }
            setPauseTarget(null);
          }}
        />
      )}

      {editingGoal && isParent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4">
          <div className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-100">
                {creating ? "Streak-Ziel anlegen" : "Streak-Ziel bearbeiten"}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setEditingGoal(null);
                  setCreating(false);
                }}
                className="text-xs text-slate-400 hover:text-slate-200"
              >
                Schließen
              </button>
            </div>

            <div className="space-y-3 text-sm">
              <label className="block space-y-1">
                <span className="text-xs text-slate-300">Titel</span>
                <input
                  type="text"
                  value={editingGoal.title}
                  onChange={(e) =>
                    setEditingGoal({ ...editingGoal, title: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
                />
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="text-xs text-slate-300">Basis-Ziel (Tage)</span>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={editingGoal.targetDays}
                    onChange={(e) =>
                      setEditingGoal({
                        ...editingGoal,
                        targetDays: Math.max(1, Number(e.target.value) || 7),
                      })
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs text-slate-300">Meilensteine (Komma)</span>
                  <input
                    type="text"
                    value={milestonesText}
                    onChange={(e) => setMilestonesText(e.target.value)}
                    placeholder="7, 14, 30"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
                  />
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="text-xs text-slate-300">Streak-Rhythmus</span>
                  <select
                    value={normalizeScheduleMode(editingGoal.scheduleMode)}
                    onChange={(e) =>
                      setEditingGoal({
                        ...editingGoal,
                        scheduleMode: normalizeScheduleMode(e.target.value),
                      })
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-slate-100"
                  >
                    <option value="daily">Täglich (Mo–So)</option>
                    <option value="weekdays">Montag–Freitag (Wochenende frei)</option>
                  </select>
                </label>

                <label className="flex items-end pb-1">
                  <span className="flex w-full cursor-pointer items-center gap-2 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200">
                    <input
                      type="checkbox"
                      checked={Boolean(editingGoal.paused)}
                      onChange={(e) =>
                        setEditingGoal({
                          ...editingGoal,
                          paused: e.target.checked,
                          pauseReason: e.target.checked
                            ? editingGoal.pauseReason || "Urlaub"
                            : "",
                          pausedUntil: e.target.checked
                            ? editingGoal.pausedUntil || ""
                            : "",
                        })
                      }
                      className="rounded border-slate-600 bg-slate-900"
                    />
                    Ziel pausieren
                  </span>
                </label>
              </div>

              {editingGoal.paused && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block space-y-1">
                    <span className="text-xs text-slate-300">Pausengrund</span>
                    <input
                      type="text"
                      value={editingGoal.pauseReason ?? ""}
                      onChange={(e) =>
                        setEditingGoal({
                          ...editingGoal,
                          pauseReason: e.target.value,
                        })
                      }
                      placeholder="z. B. Urlaub, krank"
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs text-slate-300">
                      Pausieren bis (optional)
                    </span>
                    <input
                      type="date"
                      min={todayKey}
                      value={editingGoal.pausedUntil ?? ""}
                      onChange={(e) =>
                        setEditingGoal({
                          ...editingGoal,
                          pausedUntil: e.target.value,
                        })
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
                    />
                  </label>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="text-xs text-slate-300">Basis-Bonus-Typ</span>
                  <select
                    value={editingGoal.rewardType}
                    onChange={(e) =>
                      setEditingGoal({
                        ...editingGoal,
                        rewardType: normalizeStreakRewardType(e.target.value),
                      })
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-slate-100"
                  >
                    <option value="screen_time_min">Spielzeit (Min.)</option>
                    <option value="money_eur">Bonus-Geld (€)</option>
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs text-slate-300">Basis-Betrag</span>
                  <input
                    type="number"
                    min={0.5}
                    step={editingGoal.rewardType === "money_eur" ? "0.5" : "1"}
                    value={editingGoal.rewardAmount}
                    onChange={(e) =>
                      setEditingGoal({
                        ...editingGoal,
                        rewardAmount: Number(e.target.value),
                      })
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
                  />
                </label>
              </div>

              <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                <p className="text-xs font-medium text-slate-200">
                  Boni pro Meilenstein
                </p>
                {draftMilestones.map((days) => {
                  const fallbackFactor = days >= 30 ? 3 : days >= 14 ? 2 : 1;
                  const current = draftRewards[days] ?? {
                    rewardType: editingGoal.rewardType,
                    rewardAmount:
                      editingGoal.rewardType === "money_eur"
                        ? Number(
                            (editingGoal.rewardAmount * fallbackFactor).toFixed(2)
                          )
                        : Math.round(editingGoal.rewardAmount * fallbackFactor),
                  };

                  return (
                    <div
                      key={days}
                      className="grid grid-cols-[64px_1fr_110px] items-center gap-2"
                    >
                      <span className="text-xs font-medium text-amber-300">
                        {days} Tage
                      </span>
                      <select
                        value={current.rewardType}
                        onChange={(e) => {
                          const nextType = normalizeStreakRewardType(
                            e.target.value
                          );
                          setDraftRewards((prev) => ({
                            ...prev,
                            [days]: {
                              rewardType: nextType,
                              rewardAmount: current.rewardAmount,
                            },
                          }));
                        }}
                        className="rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-slate-100"
                      >
                        <option value="screen_time_min">Spielzeit (Min.)</option>
                        <option value="money_eur">Bonus-Geld (€)</option>
                      </select>
                      <input
                        type="number"
                        min={0.5}
                        step={current.rewardType === "money_eur" ? "0.5" : "1"}
                        value={current.rewardAmount}
                        onChange={(e) =>
                          setDraftRewards((prev) => ({
                            ...prev,
                            [days]: {
                              rewardType: current.rewardType,
                              rewardAmount: Number(e.target.value),
                            },
                          }))
                        }
                        className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100"
                      />
                    </div>
                  );
                })}
              </div>

              <label className="block space-y-1">
                <span className="text-xs text-slate-300">
                  Aufgabe verknüpfen (optional)
                </span>
                <select
                  value={editingGoal.taskId ?? ""}
                  onChange={(e) =>
                    setEditingGoal({
                      ...editingGoal,
                      taskId: e.target.value || undefined,
                    })
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-slate-100"
                >
                  <option value="">Kein Task (Gesamt-Streak)</option>
                  {selectableTasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title} ({t.streak?.count ?? 0}d)
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setEditingGoal(null);
                  setCreating(false);
                }}
                className="rounded border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
              >
                Abbrechen
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="rounded bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
              >
                Speichern
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}