"use client";

import { useState } from "react";
import { Cadence, ChoreTask, HouseholdMember, RewardType } from "@/types/household";

type EditTaskModalProps = {
  task: ChoreTask;
  members: HouseholdMember[];
  onSave: (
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
  ) => void;
  onDelete: (taskId: string) => void;
  onClose: () => void;
};

function sanitizeRewards(
  isParentAssignee: boolean,
  rewardType: RewardType,
  screenTimeMinRaw: string,
  moneyEurRaw: string
): {
  rewardType: RewardType;
  screenTimeMin: number;
  moneyEur: number;
} {
  if (isParentAssignee) {
    return {
      rewardType: "screen_time_min",
      screenTimeMin: 0,
      moneyEur: 0,
    };
  }

  const parsedMin = Number(screenTimeMinRaw);
  const parsedEur = Number(moneyEurRaw);

  return {
    rewardType,
    screenTimeMin: Number.isFinite(parsedMin) ? Math.max(0, Math.round(parsedMin)) : 0,
    moneyEur: Number.isFinite(parsedEur) ? Math.max(0, Number(parsedEur.toFixed(2))) : 0,
  };
}

export function EditTaskModal({
  task,
  members,
  onSave,
  onDelete,
  onClose,
}: EditTaskModalProps) {
  const initialIsParent =
    members.find((m) => m.id === task.assigneeId)?.role === "parent";

  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description);
  const [cadence, setCadence] = useState<Cadence>(task.cadence);
  const [assigneeId, setAssigneeId] = useState(task.assigneeId);
  const [rewardType, setRewardType] = useState<RewardType>(
    initialIsParent ? "screen_time_min" : task.rewardType
  );
  const [screenTimeMin, setScreenTimeMin] = useState(
    initialIsParent ? "0" : String(task.screenTimeMin)
  );
  const [moneyEur, setMoneyEur] = useState(
    initialIsParent ? "0" : String(task.moneyEur)
  );
  const [confirmDelete, setConfirmDelete] = useState(false);

  const selectedMember = members.find((m) => m.id === assigneeId);
  const isParentAssignee = selectedMember?.role === "parent";

  function handleAssigneeChange(nextAssigneeId: string) {
    setAssigneeId(nextAssigneeId);
    const nextMember = members.find((m) => m.id === nextAssigneeId);
    if (nextMember?.role === "parent") {
      setScreenTimeMin("0");
      setMoneyEur("0");
      setRewardType("screen_time_min");
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) return;

    const rewards = sanitizeRewards(
      isParentAssignee,
      rewardType,
      screenTimeMin,
      moneyEur
    );

    onSave(task.id, {
      title: trimmedTitle,
      description: description.trim(),
      cadence,
      assigneeId,
      ...rewards,
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-base font-semibold text-slate-100">Aufgabe bearbeiten</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          >
            Schließen
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="space-y-1">
            <label htmlFor="edit-task-title" className="block text-xs text-slate-300">
              Titel
            </label>
            <input
              id="edit-task-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-emerald-400"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="edit-task-desc" className="block text-xs text-slate-300">
              Beschreibung
            </label>
            <textarea
              id="edit-task-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-emerald-400"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="edit-task-cadence" className="block text-xs text-slate-300">
                Turnus
              </label>
              <select
                id="edit-task-cadence"
                value={cadence}
                onChange={(e) => setCadence(e.target.value as Cadence)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-emerald-400"
              >
                <option value="daily">Täglich</option>
                <option value="weekly">Wöchentlich</option>
                <option value="monthly">Monatlich</option>
                <option value="once">Einmalig</option>
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="edit-task-assignee" className="block text-xs text-slate-300">
                Zuweisung
              </label>
              <select
                id="edit-task-assignee"
                value={assigneeId}
                onChange={(e) => handleAssigneeChange(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-emerald-400"
              >
                <option value="any">Alle / Offen</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} {m.role === "parent" ? "(ohne Konto)" : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {isParentAssignee ? (
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2.5 text-xs text-slate-400">
              Eltern-Aufgaben dienen nur der Koordination und erzeugen kein Guthaben oder Streak.
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <label htmlFor="edit-task-reward" className="block text-xs text-slate-300">
                  Belohnungstyp
                </label>
                <select
                  id="edit-task-reward"
                  value={rewardType}
                  onChange={(e) => setRewardType(e.target.value as RewardType)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-emerald-400"
                >
                  <option value="screen_time_min">Spielzeit (Min.)</option>
                  <option value="money_eur">Geld (€)</option>
                  <option value="both">Beides</option>
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="edit-task-min" className="block text-xs text-slate-300">
                  Minuten
                </label>
                <input
                  id="edit-task-min"
                  type="number"
                  min={0}
                  step={5}
                  value={screenTimeMin}
                  onChange={(e) => setScreenTimeMin(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-emerald-400"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="edit-task-eur" className="block text-xs text-slate-300">
                  Betrag (€)
                </label>
                <input
                  id="edit-task-eur"
                  type="number"
                  min={0}
                  step={0.5}
                  value={moneyEur}
                  onChange={(e) => setMoneyEur(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-emerald-400"
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3">
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="rounded-lg border border-rose-500/40 px-3 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/10"
              >
                Aufgabe löschen
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onDelete(task.id)}
                  className="rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-500"
                >
                  Endgültig löschen
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="rounded-lg px-2 py-2 text-xs text-slate-400 hover:text-slate-200"
                >
                  Abbrechen
                </button>
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs text-slate-300 hover:bg-slate-800"
              >
                Abbrechen
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
              >
                Speichern
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}