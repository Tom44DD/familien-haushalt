"use client";

import { useMemo, useState } from "react";
import { Cadence, ChoreTask, HouseholdMember } from "@/types/household";

type TaskSortMode = "default" | "open_for_all" | "name";

type TaskListProps = {
  tasks: ChoreTask[];
  members: HouseholdMember[];
  filterCadence: Cadence | "all";
  isParent: boolean;
  onFilterChange: (cadence: Cadence | "all") => void;
  onMarkCompleted: (taskId: string) => void;
  onApprove: (taskId: string) => void;
  onReopen: (taskId: string) => void;
  onEditTask: (task: ChoreTask) => void;
};

const CADENCE_LABELS: Record<Cadence | "all", string> = {
  all: "Alle",
  once: "Einmalig",
  daily: "Täglich",
  weekly: "Wöchentlich",
  monthly: "Monatlich",
};

const CADENCE_ORDER: Cadence[] = ["daily", "weekly", "monthly", "once"];

const STATUS_BADGE: Record<ChoreTask["status"], { label: string; className: string }> = {
  open: { label: "Offen", className: "bg-slate-800 text-slate-200" },
  pending_approval: {
    label: "Wartet auf Freigabe",
    className: "bg-amber-500/20 text-amber-300",
  },
  approved: {
    label: "Freigegeben",
    className: "bg-emerald-500/20 text-emerald-300",
  },
};

function getStatusPriority(status: ChoreTask["status"]): number {
  if (status === "open") return 0;
  if (status === "pending_approval") return 1;
  return 2;
}

function getCadencePriority(cadence: Cadence): number {
  const idx = CADENCE_ORDER.indexOf(cadence);
  return idx === -1 ? CADENCE_ORDER.length : idx;
}

function isOpenForAll(task: ChoreTask): boolean {
  return !task.assigneeId || task.assigneeId === "any";
}

export function TaskList({
  tasks,
  members,
  filterCadence,
  isParent,
  onFilterChange,
  onMarkCompleted,
  onApprove,
  onReopen,
  onEditTask,
}: TaskListProps) {
  const [sortMode, setSortMode] = useState<TaskSortMode>("default");

  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members]
  );

  function findMember(id?: string) {
    if (!id || id === "any") return undefined;
    return memberMap.get(id);
  }

  function memberName(id?: string) {
    if (!id) return "—";
    if (id === "any") return "Alle";
    return findMember(id)?.name ?? id;
  }

  const sortedTasks = useMemo(() => {
    const copy = [...tasks];
    copy.sort((a, b) => {
      const statusDiff = getStatusPriority(a.status) - getStatusPriority(b.status);
      if (statusDiff !== 0) return statusDiff;

      if (filterCadence === "all") {
        const cadenceDiff = getCadencePriority(a.cadence) - getCadencePriority(b.cadence);
        if (cadenceDiff !== 0) return cadenceDiff;
      }

      if (sortMode === "open_for_all") {
        const allDiff = Number(isOpenForAll(b)) - Number(isOpenForAll(a));
        if (allDiff !== 0) return allDiff;
      }

      if (sortMode === "name") {
        const nameDiff = a.title.localeCompare(b.title, "de", {
          sensitivity: "base",
        });
        if (nameDiff !== 0) return nameDiff;
        const allDiff = Number(isOpenForAll(b)) - Number(isOpenForAll(a));
        if (allDiff !== 0) return allDiff;
      }

      if (sortMode === "default") {
        const allDiff = Number(isOpenForAll(b)) - Number(isOpenForAll(a));
        if (allDiff !== 0) return allDiff;
      }

      return a.title.localeCompare(b.title, "de", { sensitivity: "base" });
    });
    return copy;
  }, [tasks, sortMode, filterCadence]);

  const groupedTasks = useMemo(() => {
    const order = filterCadence === "all" ? CADENCE_ORDER : [filterCadence];
    return order
      .map((cadence) => ({
        cadence,
        label: CADENCE_LABELS[cadence],
        items: sortedTasks.filter((t) => t.cadence === cadence),
      }))
      .filter((group) => group.items.length > 0);
  }, [sortedTasks, filterCadence]);

  function renderTaskRow(task: ChoreTask) {
    const badge = STATUS_BADGE[task.status];
    const assignee = findMember(task.assigneeId);
    const isParentAssignee = assignee?.role === "parent";
    const openForAll = isOpenForAll(task);

    const rewardText: string[] = [];
    if (!isParentAssignee) {
      if (task.rewardType === "screen_time_min" || task.rewardType === "both") {
        if (task.screenTimeMin > 0) rewardText.push(`${task.screenTimeMin} Min.`);
      }
      if (task.rewardType === "money_eur" || task.rewardType === "both") {
        if (task.moneyEur > 0) {
          rewardText.push(`${task.moneyEur.toFixed(2).replace(".", ",")} €`);
        }
      }
    }

    return (
      <li
        key={task.id}
        className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 sm:flex-row sm:items-center"
      >
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-slate-100">{task.title}</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${badge.className}`}
            >
              {badge.label}
            </span>
            {openForAll && task.status === "open" && (
              <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[11px] font-medium text-sky-300">
                Für alle
              </span>
            )}
          </div>
          {task.description && (
            <p className="text-xs text-slate-400">{task.description}</p>
          )}
          <div className="flex flex-wrap gap-3 text-[11px] text-slate-500">
            <span>{CADENCE_LABELS[task.cadence]}</span>
            <span>Zuweisung: {memberName(task.assigneeId)}</span>
            {isParentAssignee ? (
              <span className="text-slate-400">Ohne Guthaben</span>
            ) : (
              rewardText.length > 0 && (
                <span className="text-emerald-400">
                  Belohnung: {rewardText.join(" + ")}
                </span>
              )
            )}
            {task.completedById && (
              <span>Erledigt von: {memberName(task.completedById)}</span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {task.status === "open" && (
            <button
              type="button"
              onClick={() => onMarkCompleted(task.id)}
              className="rounded-lg bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/25"
            >
              Erledigt melden
            </button>
          )}

          {isParent && task.status === "pending_approval" && (
            <button
              type="button"
              onClick={() => onApprove(task.id)}
              className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
            >
              Freigeben
            </button>
          )}

          {isParent && task.status !== "open" && (
            <button
              type="button"
              onClick={() => onReopen(task.id)}
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
            >
              Neu öffnen
            </button>
          )}

          {isParent && (
            <button
              type="button"
              onClick={() => onEditTask(task)}
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
            >
              Bearbeiten
            </button>
          )}
        </div>
      </li>
    );
  }

  return (
    <section className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-100">Aufgaben</h2>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1.5">
            {(["all", "daily", "weekly", "monthly", "once"] as const).map((cadence) => (
              <button
                key={cadence}
                type="button"
                onClick={() => onFilterChange(cadence)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  filterCadence === cadence
                    ? "bg-emerald-500 text-slate-950"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                {CADENCE_LABELS[cadence]}
              </button>
            ))}
          </div>

          <select
            aria-label="Aufgaben sortieren"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as TaskSortMode)}
            className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
          >
            <option value="default">Sortierung: Offen für alle + Name</option>
            <option value="open_for_all">Sortierung: Offen für alle zuerst</option>
            <option value="name">Sortierung: Name (A–Z)</option>
          </select>
        </div>
      </div>

      {groupedTasks.length === 0 ? (
        <p className="py-4 text-center text-xs text-slate-400">
          Keine Aufgaben für diesen Filter vorhanden.
        </p>
      ) : (
        <div className="space-y-5">
          {groupedTasks.map((group) => (
            <div key={group.cadence} className="space-y-2.5">
              <div className="flex items-center gap-3 pt-1">
                <span className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
                  {group.label}
                </span>
                <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] text-slate-400">
                  {group.items.length}
                </span>
                <div className="h-px flex-1 bg-slate-800" />
              </div>

              <ul className="space-y-2.5">{group.items.map(renderTaskRow)}</ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}