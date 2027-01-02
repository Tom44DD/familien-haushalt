"use client";

import { useState } from "react";
import { getBerlinDateKey } from "@/lib/taskCadenceReset";
import type {
  Cadence,
  ChoreTask,
  HouseholdMember,
  IntervalUnit,
  RewardType,
  TaskRecurrence,
  TaskStreakConfig,
} from "@/types/household";

type EditTaskModalProps = {
  task: ChoreTask;
  members: HouseholdMember[];
  onSave: (
    taskId: string,
    patch: {
      title: string;
      description: string;
      cadence: Cadence;
      recurrence?: TaskRecurrence;
      dueDate?: string;
      assigneeId: string;
      rewardType: RewardType;
      screenTimeMin: number;
      moneyEur: number;
      streak?: TaskStreakConfig;
    }
  ) => void;
  onDelete: (taskId: string) => void;
  onClose: () => void;
};

type RecurrencePreset =
  | "every_2_days"
  | "every_14_days"
  | "every_2_weeks"
  | "custom";

function detectRecurrencePreset(
  recurrence: TaskRecurrence | undefined
): RecurrencePreset {
  if (!recurrence) return "every_2_days";
  if (recurrence.unit === "days" && recurrence.interval === 2) {
    return "every_2_days";
  }
  if (recurrence.unit === "days" && recurrence.interval === 14) {
    return "every_14_days";
  }
  if (recurrence.unit === "weeks" && recurrence.interval === 2) {
    return "every_2_weeks";
  }
  return "custom";
}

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
    screenTimeMin: Number.isFinite(parsedMin)
      ? Math.max(0, Math.round(parsedMin))
      : 0,
    moneyEur: Number.isFinite(parsedEur)
      ? Math.max(0, Number(parsedEur.toFixed(2)))
      : 0,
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
  const initialPreset = detectRecurrencePreset(task.recurrence);

  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description);
  const [cadence, setCadence] = useState<Cadence>(task.cadence);
  const [recurrencePreset, setRecurrencePreset] =
    useState<RecurrencePreset>(initialPreset);
  const [customUnit, setCustomUnit] = useState<IntervalUnit>(
    task.recurrence?.unit ?? "days"
  );
  const [customInterval, setCustomInterval] = useState<number>(
    task.recurrence?.interval ?? 2
  );
  const [anchorDate, setAnchorDate] = useState<string>(
    task.recurrence?.anchorDate ?? getBerlinDateKey()
  );
  const [dueDate, setDueDate] = useState<string>(
    task.cadence === "once" ? task.dueDate ?? "" : ""
  );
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
  const [streakEnabled, setStreakEnabled] = useState(
    !initialIsParent && Boolean(task.streak?.enabled)
  );
  const [streakTargetDays, setStreakTargetDays] = useState(
    String(task.streak?.targetDays ?? 7)
  );
  const [confirmDelete, setConfirmDelete] = useState(false);

  const selectedMember = members.find((m) => m.id === assigneeId);
  const isParentAssignee = selectedMember?.role === "parent";

  function handleCadenceChange(nextCadence: Cadence) {
    setCadence(nextCadence);
    if (nextCadence !== "once") {
      setDueDate("");
    }
    if (nextCadence === "custom" && !anchorDate) {
      setAnchorDate(getBerlinDateKey());
    }
  }

  function handlePresetChange(nextPreset: RecurrencePreset) {
    setRecurrencePreset(nextPreset);
    if (nextPreset === "every_2_days") {
      setCustomUnit("days");
      setCustomInterval(2);
    } else if (nextPreset === "every_14_days") {
      setCustomUnit("days");
      setCustomInterval(14);
    } else if (nextPreset === "every_2_weeks") {
      setCustomUnit("weeks");
      setCustomInterval(2);
    }
  }

  function handleAssigneeChange(nextAssigneeId: string) {
    setAssigneeId(nextAssigneeId);
    const nextMember = members.find((m) => m.id === nextAssigneeId);
    if (nextMember?.role === "parent") {
      setScreenTimeMin("0");
      setMoneyEur("0");
      setRewardType("screen_time_min");
      setStreakEnabled(false);
    }
  }

  function buildRecurrence(): TaskRecurrence | undefined {
    if (cadence !== "custom") return undefined;

    const unit: IntervalUnit =
      recurrencePreset === "every_2_weeks"
        ? "weeks"
        : recurrencePreset === "custom"
          ? customUnit
          : "days";

    const rawInterval =
      recurrencePreset === "every_2_days"
        ? 2
        : recurrencePreset === "every_14_days"
          ? 14
          : recurrencePreset === "every_2_weeks"
            ? 2
            : customInterval;

    const interval = Number.isFinite(rawInterval)
      ? Math.min(365, Math.max(1, Math.round(rawInterval)))
      : 2;

    const safeAnchor = /^\d{4}-\d{2}-\d{2}$/.test(anchorDate)
      ? anchorDate
      : getBerlinDateKey();

    return { unit, interval, anchorDate: safeAnchor };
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

    const parsedTarget = Number(streakTargetDays);
    const safeTargetDays = Number.isFinite(parsedTarget)
      ? Math.max(1, Math.round(parsedTarget))
      : 7;

    const effectiveScheduleMode =
      cadence === "weekdays" ? "weekdays" : task.streak?.scheduleMode;

    const nextStreak: TaskStreakConfig | undefined =
      !isParentAssignee && streakEnabled
        ? {
            enabled: true,
            count: task.streak?.count ?? 0,
            targetDays: safeTargetDays,
            lastApprovedDate: task.streak?.lastApprovedDate,
            scheduleMode: effectiveScheduleMode,
            paused: task.streak?.paused,
            pauseReason: task.streak?.pauseReason,
            pausedAt: task.streak?.pausedAt,
            pausedUntil: task.streak?.pausedUntil,
          }
        : task.streak
          ? {
              enabled: false,
              count: task.streak.count ?? 0,
              targetDays: safeTargetDays,
              lastApprovedDate: task.streak.lastApprovedDate,
              scheduleMode: effectiveScheduleMode,
              paused: task.streak.paused,
              pauseReason: task.streak.pauseReason,
              pausedAt: task.streak.pausedAt,
              pausedUntil: task.streak.pausedUntil,
            }
          : undefined;

    const recurrence = buildRecurrence();

    onSave(task.id, {
      title: trimmedTitle,
      description: description.trim(),
      cadence,
      recurrence,
      dueDate: cadence === "once" && dueDate.trim() ? dueDate.trim() : undefined,
      assigneeId,
      ...rewards,
      ...(nextStreak ? { streak: nextStreak } : {}),
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-base font-semibold text-slate-100">
            Aufgabe bearbeiten
          </h3>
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
            <label
              htmlFor="edit-task-title"
              className="block text-xs text-slate-300"
            >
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
            <label
              htmlFor="edit-task-desc"
              className="block text-xs text-slate-300"
            >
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
              <label
                htmlFor="edit-task-cadence"
                className="block text-xs text-slate-300"
              >
                Turnus
              </label>
              <select
                id="edit-task-cadence"
                value={cadence}
                onChange={(e) => handleCadenceChange(e.target.value as Cadence)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-emerald-400"
              >
                <option value="daily">Täglich</option>
                <option value="weekdays">Montag–Freitag (Mo–Fr)</option>
                <option value="custom">Intervall (z. B. alle 2 / 14 Tage)</option>
                <option value="weekly">Wöchentlich</option>
                <option value="monthly">Monatlich</option>
                <option value="once">Einmalig</option>
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="edit-task-assignee"
                className="block text-xs text-slate-300"
              >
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

          {cadence === "custom" && (
            <div className="grid gap-2 rounded-lg border border-slate-800 bg-slate-950/70 p-3 sm:grid-cols-3">
              <label className="flex flex-col gap-1 text-xs text-slate-300">
                <span>Vorlage</span>
                <select
                  value={recurrencePreset}
                  onChange={(e) =>
                    handlePresetChange(e.target.value as RecurrencePreset)
                  }
                  className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-slate-100"
                >
                  <option value="every_2_days">Alle 2 Tage</option>
                  <option value="every_14_days">Alle 14 Tage</option>
                  <option value="every_2_weeks">Alle 2 Wochen</option>
                  <option value="custom">Freies Intervall</option>
                </select>
              </label>

              {recurrencePreset === "custom" ? (
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1 text-xs text-slate-300">
                    <span>Alle X</span>
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={customInterval}
                      onChange={(e) =>
                        setCustomInterval(Number(e.target.value))
                      }
                      className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-slate-100"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs text-slate-300">
                    <span>Einheit</span>
                    <select
                      value={customUnit}
                      onChange={(e) =>
                        setCustomUnit(e.target.value as IntervalUnit)
                      }
                      className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-slate-100"
                    >
                      <option value="days">Tage</option>
                      <option value="weeks">Wochen</option>
                    </select>
                  </label>
                </div>
              ) : (
                <div className="flex items-end pb-1.5 text-xs text-cyan-300">
                  {recurrencePreset === "every_2_days" &&
                    "Wiederholt sich jeden 2. Tag."}
                  {recurrencePreset === "every_14_days" &&
                    "Wiederholt sich alle 14 Tage."}
                  {recurrencePreset === "every_2_weeks" &&
                    "Wiederholt sich alle 2 Wochen."}
                </div>
              )}

              <label className="flex flex-col gap-1 text-xs text-slate-300">
                <span>Startdatum (Anker)</span>
                <input
                  type="date"
                  value={anchorDate}
                  onChange={(e) => setAnchorDate(e.target.value)}
                  className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-slate-100"
                />
              </label>
            </div>
          )}

          {cadence === "once" && (
            <div className="space-y-1">
              <label
                htmlFor="edit-task-due-date"
                className="block text-xs text-slate-300"
              >
                Deadline (optional)
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="edit-task-due-date"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-emerald-400"
                />
                {dueDate && (
                  <button
                    type="button"
                    onClick={() => setDueDate("")}
                    className="shrink-0 rounded-lg border border-slate-700 px-2.5 py-2 text-xs text-slate-300 hover:bg-slate-800"
                  >
                    Leeren
                  </button>
                )}
              </div>
            </div>
          )}

          {isParentAssignee ? (
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2.5 text-xs text-slate-400">
              Eltern-Aufgaben dienen nur der Koordination und erzeugen kein Guthaben oder Streak.
            </div>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <label
                    htmlFor="edit-task-reward"
                    className="block text-xs text-slate-300"
                  >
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
                  <label
                    htmlFor="edit-task-min"
                    className="block text-xs text-slate-300"
                  >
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
                  <label
                    htmlFor="edit-task-eur"
                    className="block text-xs text-slate-300"
                  >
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

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800/80 bg-slate-950/60 px-3 py-2.5">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-200">
                  <input
                    type="checkbox"
                    checked={streakEnabled}
                    onChange={(e) => setStreakEnabled(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-600 bg-slate-900 accent-emerald-500"
                  />
                  Streak für diese Aufgabe zählen
                </label>

                <div className="flex items-center gap-3">
                  {streakEnabled && (
                    <label className="flex items-center gap-1.5 text-xs text-slate-300">
                      <span>Ziel:</span>
                      <input
                        type="number"
                        min={1}
                        max={365}
                        value={streakTargetDays}
                        onChange={(e) => setStreakTargetDays(e.target.value)}
                        className="w-16 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100"
                      />
                    </label>
                  )}
                  {task.streak && (
                    <span className="text-[11px] text-slate-400">
                      Aktuell: {task.streak.count} Tage
                    </span>
                  )}
                </div>
              </div>
            </>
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