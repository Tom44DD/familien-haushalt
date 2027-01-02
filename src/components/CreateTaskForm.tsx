"use client";

import { useState } from "react";
import { getBerlinDateKey } from "@/lib/taskCadenceReset";
import type {
  Cadence,
  IntervalUnit,
  RewardType,
  StreakScheduleMode,
  TaskRecurrence,
  TaskStreakConfig,
} from "@/types/household";

export type CreateTaskInput = {
  title: string;
  description: string;
  cadence: Cadence;
  recurrence?: TaskRecurrence;
  dueDate?: string;
  assigneeId: string;
  rewardType: RewardType;
  screenTimeMin: number;
  moneyEur: number;
  saveAsTemplate?: boolean;
  templateArea?: string;
  streak?: TaskStreakConfig;
};

type CreateTaskFormProps = {
  onCreate: (input: CreateTaskInput) => void;
};

type RecurrencePreset =
  | "every_2_days"
  | "every_14_days"
  | "every_2_weeks"
  | "custom";

const PARENT_ASSIGNEES = new Set(["tom", "romina"]);
const TEMPLATE_AREAS = ["Zimmer", "Flur", "Küche", "Bad", "Sonstiges"];

export function CreateTaskForm({ onCreate }: CreateTaskFormProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [cadence, setCadence] = useState<Cadence>("weekly");
  const [recurrencePreset, setRecurrencePreset] =
    useState<RecurrencePreset>("every_2_days");
  const [customUnit, setCustomUnit] = useState<IntervalUnit>("days");
  const [customInterval, setCustomInterval] = useState<number>(2);
  const [anchorDate, setAnchorDate] = useState<string>(() => getBerlinDateKey());
  const [dueDate, setDueDate] = useState<string>("");
  const [assigneeId, setAssigneeId] = useState<string>("mia");
  const [rewardType, setRewardType] = useState<RewardType>("screen_time_min");
  const [screenTimeMin, setScreenTimeMin] = useState<number>(15);
  const [moneyEur, setMoneyEur] = useState<number>(0);
  const [saveAsTemplate, setSaveAsTemplate] = useState(false);
  const [templateArea, setTemplateArea] = useState<string>("Sonstiges");
  const [streakEnabled, setStreakEnabled] = useState(false);
  const [streakTargetDays, setStreakTargetDays] = useState<number>(7);
  const [streakScheduleMode, setStreakScheduleMode] =
    useState<StreakScheduleMode>("daily");

  const isParentAssignee = PARENT_ASSIGNEES.has(assigneeId);

  function handleCadenceChange(nextCadence: Cadence) {
    setCadence(nextCadence);
    if (nextCadence !== "once") {
      setDueDate("");
    }
    if (nextCadence === "custom" && !anchorDate) {
      setAnchorDate(getBerlinDateKey());
    }
    if (nextCadence === "weekdays") {
      setStreakScheduleMode("weekdays");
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
    if (PARENT_ASSIGNEES.has(nextAssigneeId)) {
      setScreenTimeMin(0);
      setMoneyEur(0);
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
        : recurrencePreset === "every_14_days" ||
            recurrencePreset === "every_2_weeks"
          ? recurrencePreset === "every_14_days"
            ? 14
            : 2
          : customInterval;

    const interval = Number.isFinite(rawInterval)
      ? Math.min(365, Math.max(1, Math.round(rawInterval)))
      : 2;

    const safeAnchor = /^\d{4}-\d{2}-\d{2}$/.test(anchorDate)
      ? anchorDate
      : getBerlinDateKey();

    return {
      unit,
      interval,
      anchorDate: safeAnchor,
    };
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) return;

    const safeMin = isParentAssignee
      ? 0
      : Number.isFinite(screenTimeMin)
        ? Math.max(0, screenTimeMin)
        : 0;
    const safeEur = isParentAssignee
      ? 0
      : Number.isFinite(moneyEur)
        ? Math.max(0, moneyEur)
        : 0;
    const safeTargetDays = Number.isFinite(streakTargetDays)
      ? Math.max(1, Math.round(streakTargetDays))
      : 7;

    const recurrence = buildRecurrence();
    const effectiveScheduleMode: StreakScheduleMode =
      cadence === "weekdays" ? "weekdays" : streakScheduleMode;

    onCreate({
      title: trimmedTitle,
      description: description.trim(),
      cadence,
      ...(recurrence ? { recurrence } : {}),
      dueDate: cadence === "once" && dueDate ? dueDate : undefined,
      assigneeId,
      rewardType: isParentAssignee ? "screen_time_min" : rewardType,
      screenTimeMin: safeMin,
      moneyEur: safeEur,
      saveAsTemplate,
      templateArea,
      ...(!isParentAssignee && streakEnabled
        ? {
            streak: {
              enabled: true,
              count: 0,
              targetDays: safeTargetDays,
              scheduleMode: effectiveScheduleMode,
              paused: false,
            },
          }
        : {}),
    });

    setTitle("");
    setDescription("");
    setDueDate("");
    setAnchorDate(getBerlinDateKey());
    setSaveAsTemplate(false);
    setStreakEnabled(false);
    setStreakTargetDays(7);
    setStreakScheduleMode("daily");
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-4"
    >
      <h2 className="text-lg font-semibold">Neue Haushaltsaufgabe anlegen</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <input
          type="text"
          required
          placeholder="Titel (z. B. Flur saugen)"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
        />
        <input
          type="text"
          placeholder="Kurze Beschreibung (optional)"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
        />
        <select
          value={cadence}
          onChange={(e) => handleCadenceChange(e.target.value as Cadence)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
        >
          <option value="daily">Täglich</option>
          <option value="weekdays">Montag–Freitag (Mo–Fr)</option>
          <option value="custom">Intervall (z. B. alle 2 / 14 Tage)</option>
          <option value="weekly">Wöchentlich</option>
          <option value="monthly">Monatlich</option>
          <option value="once">Einmalig</option>
        </select>
        <select
          value={assigneeId}
          onChange={(e) => handleAssigneeChange(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
        >
          <option value="mia">Mia</option>
          <option value="any">Jeder (frei wählbar)</option>
          <option value="tom">Tom (ohne Konto)</option>
          <option value="romina">Romina (ohne Konto)</option>
        </select>

        {cadence === "custom" && (
          <div className="grid gap-2 rounded-lg border border-slate-800 bg-slate-950/70 p-3 sm:col-span-2 sm:grid-cols-3">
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
                    onChange={(e) => setCustomInterval(Number(e.target.value))}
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
          <label className="flex flex-col gap-1 text-xs text-slate-300 sm:col-span-2">
            <span>Deadline (optional)</span>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
            />
          </label>
        )}

        {isParentAssignee ? (
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2.5 text-xs text-slate-400 sm:col-span-2">
            Eltern-Aufgaben dienen nur der Koordination und erzeugen kein Guthaben oder Streak.
          </div>
        ) : (
          <>
            <select
              value={rewardType}
              onChange={(e) => setRewardType(e.target.value as RewardType)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
            >
              <option value="screen_time_min">Bonus-Spielzeit (Min.)</option>
              <option value="money_eur">Geldbetrag (€)</option>
              <option value="both">Spielzeit + Geld</option>
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                min={0}
                step={5}
                value={screenTimeMin}
                onChange={(e) => setScreenTimeMin(Number(e.target.value))}
                placeholder="Minuten"
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
              />
              <input
                type="number"
                min={0}
                step={0.5}
                value={moneyEur}
                onChange={(e) => setMoneyEur(Number(e.target.value))}
                placeholder="Euro"
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
          </>
        )}
      </div>

      {!isParentAssignee && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-800/80 bg-slate-950/60 px-3 py-2.5">
          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-200">
            <input
              type="checkbox"
              checked={streakEnabled}
              onChange={(e) => setStreakEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-slate-600 bg-slate-900 accent-emerald-500"
            />
            Streak für diese Aufgabe zählen
          </label>

          {streakEnabled && (
            <>
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <span>Ziel (Tage):</span>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={streakTargetDays}
                  onChange={(e) => setStreakTargetDays(Number(e.target.value))}
                  className="w-20 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100"
                />
              </label>

              <label className="flex items-center gap-2 text-xs text-slate-300">
                <span>Rhythmus:</span>
                <select
                  value={streakScheduleMode}
                  onChange={(e) =>
                    setStreakScheduleMode(e.target.value as StreakScheduleMode)
                  }
                  className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100"
                >
                  <option value="daily">Täglich (Mo–So)</option>
                  <option value="weekdays">Mo–Fr</option>
                </select>
              </label>
            </>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-800/80 bg-slate-950/60 px-3 py-2.5">
        <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-200">
          <input
            type="checkbox"
            checked={saveAsTemplate}
            onChange={(e) => setSaveAsTemplate(e.target.checked)}
            className="h-4 w-4 rounded border-slate-600 bg-slate-900 accent-emerald-500"
          />
          In Vorlagenkatalog übernehmen
        </label>

        {saveAsTemplate && (
          <select
            aria-label="Bereich für Vorlage"
            value={templateArea}
            onChange={(e) => setTemplateArea(e.target.value)}
            className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-200"
          >
            {TEMPLATE_AREAS.map((area) => (
              <option key={area} value={area}>
                Bereich: {area}
              </option>
            ))}
          </select>
        )}
      </div>

      <button
        type="submit"
        className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
      >
        Aufgabe speichern
      </button>
    </form>
  );
}