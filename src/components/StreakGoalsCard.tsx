"use client";

import { useMemo, useState } from "react";
import type { ChoreTask, FamilyMember, StreakGoal } from "@/types/household";

type StreakGoalsCardProps = {
  child: FamilyMember;
  streakGoals: StreakGoal[];
  tasks: ChoreTask[];
  isParent: boolean;
  onSaveGoal: (goal: Omit<StreakGoal, "id"> & { id?: string }) => void;
  onDeleteGoal: (goalId: string) => void;
  onClaimBonus: (goalId: string) => void;
};

function formatBonus(goal: StreakGoal): string {
  if (goal.rewardType === "money_eur") {
    return `+${Number(goal.rewardAmount).toFixed(2).replace(".", ",")} €`;
  }
  return `+${Math.round(goal.rewardAmount)} Min.`;
}

export function StreakGoalsCard({
  child,
  streakGoals,
  tasks,
  isParent,
  onSaveGoal,
  onDeleteGoal,
  onClaimBonus,
}: StreakGoalsCardProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [targetDays, setTargetDays] = useState("7");
  const [taskId, setTaskId] = useState<string>("");
  const [rewardType, setRewardType] = useState<"money_eur" | "screen_time_min">(
    "money_eur"
  );
  const [rewardAmount, setRewardAmount] = useState("5");
  const [showForm, setShowForm] = useState(false);

  const streakTasks = useMemo(
    () => tasks.filter((t) => t.streak?.enabled),
    [tasks]
  );

  function startCreate() {
    setEditingId(null);
    setTitle("");
    setTargetDays("7");
    setTaskId("");
    setRewardType("money_eur");
    setRewardAmount("5");
    setShowForm(true);
  }

  function startEdit(goal: StreakGoal) {
    setEditingId(goal.id);
    setTitle(goal.title);
    setTargetDays(String(goal.targetDays));
    setTaskId(goal.taskId ?? "");
    setRewardType(goal.rewardType);
    setRewardAmount(String(goal.rewardAmount));
    setShowForm(true);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    const parsedDays = Math.max(1, Math.round(Number(targetDays) || 7));
    const parsedAmount =
      rewardType === "money_eur"
        ? Math.max(0.5, Number((Number(rewardAmount) || 5).toFixed(2)))
        : Math.max(1, Math.round(Number(rewardAmount) || 30));

    onSaveGoal({
      ...(editingId ? { id: editingId } : {}),
      title: trimmed,
      targetDays: parsedDays,
      taskId: taskId || undefined,
      rewardType,
      rewardAmount: parsedAmount,
      active: true,
    });

    setShowForm(false);
    setEditingId(null);
  }

  function getProgress(goal: StreakGoal): { current: number; taskTitle?: string } {
    if (goal.taskId) {
      const linked = tasks.find((t) => t.id === goal.taskId);
      if (linked?.streak?.enabled) {
        return { current: linked.streak.count ?? 0, taskTitle: linked.title };
      }
    }
    return { current: child.streakDays ?? 0 };
  }

  return (
    <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Streak-Ziele</h2>
          <p className="text-xs text-slate-400">
            Serien-Ziele für {child.name} (optional an eine Aufgabe gekoppelt).
          </p>
        </div>
        {isParent && (
          <button
            type="button"
            onClick={showForm ? () => setShowForm(false) : startCreate}
            className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
          >
            {showForm ? "Abbrechen" : "+ Streak-Ziel"}
          </button>
        )}
      </div>

      {isParent && showForm && (
        <form
          onSubmit={handleSubmit}
          className="grid gap-2.5 rounded-xl border border-slate-800 bg-slate-950/80 p-3 sm:grid-cols-2"
        >
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Titel (z. B. 7 Tage Zähneputzen)"
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100"
          />
          <select
            value={taskId}
            onChange={(e) => setTaskId(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100"
          >
            <option value="">Gesamt-Streak ({child.name})</option>
            {streakTasks.map((t) => (
              <option key={t.id} value={t.id}>
                Aufgabe: {t.title} ({t.streak?.count ?? 0} Tage)
              </option>
            ))}
          </select>
          <input
            type="number"
            min={1}
            max={365}
            value={targetDays}
            onChange={(e) => setTargetDays(e.target.value)}
            placeholder="Ziel-Tage"
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100"
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={rewardType}
              onChange={(e) =>
                setRewardType(e.target.value as "money_eur" | "screen_time_min")
              }
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100"
            >
              <option value="money_eur">Bonus (€)</option>
              <option value="screen_time_min">Spielzeit (Min.)</option>
            </select>
            <input
              type="number"
              min={rewardType === "money_eur" ? 0.5 : 1}
              step={rewardType === "money_eur" ? 0.5 : 5}
              value={rewardAmount}
              onChange={(e) => setRewardAmount(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100"
            />
          </div>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <button
              type="submit"
              className="rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
            >
              {editingId ? "Aktualisieren" : "Speichern"}
            </button>
          </div>
        </form>
      )}

      {streakGoals.length === 0 ? (
        <p className="text-xs text-slate-400">Noch keine Streak-Ziele angelegt.</p>
      ) : (
        <div className="space-y-2">
          {streakGoals.map((goal) => {
            const { current, taskTitle } = getProgress(goal);
            const pct = Math.min(100, Math.round((current / goal.targetDays) * 100));
            const reached = current >= goal.targetDays;
            const claimed = Boolean(goal.claimedAt);

            return (
              <div
                key={goal.id}
                className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-medium text-slate-100">{goal.title}</p>
                      <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                        {formatBonus(goal)}
                      </span>
                      {claimed && (
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                          Ausgezahlt
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400">
                      {current} / {goal.targetDays} Tage
                      {taskTitle ? ` · Task: ${taskTitle}` : " · Gesamt-Streak"}
                    </p>
                  </div>

                  {isParent && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {reached && !claimed && (
                        <button
                          type="button"
                          onClick={() => onClaimBonus(goal.id)}
                          className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25"
                        >
                          Bonus auszahlen
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => startEdit(goal)}
                        className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:border-slate-500"
                      >
                        Bearbeiten
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteGoal(goal.id)}
                        className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
                      >
                        Löschen
                      </button>
                    </div>
                  )}
                </div>

                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-emerald-400 transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}