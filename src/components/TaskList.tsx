"use client";

import { cadenceLabel, formatReward } from "@/lib/householdFormat";
import { Cadence, ChoreTask, HouseholdMember } from "@/types/household";

type TaskListProps = {
  tasks: ChoreTask[];
  members: HouseholdMember[];
  filterCadence: Cadence | "all";
  isParent: boolean;
  onFilterChange: (cadence: Cadence | "all") => void;
  onMarkCompleted: (taskId: string) => void;
  onApprove: (taskId: string) => void;
  onReopen: (taskId: string) => void;
};

export function TaskList({
  tasks,
  members,
  filterCadence,
  isParent,
  onFilterChange,
  onMarkCompleted,
  onApprove,
  onReopen,
}: TaskListProps) {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Aufgabenplan</h2>
        <div className="flex flex-wrap gap-1.5">
          {(["all", "daily", "weekly", "monthly", "once"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => onFilterChange(tab)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                filterCadence === tab
                  ? "bg-slate-100 text-slate-950"
                  : "bg-slate-900 text-slate-400 hover:text-slate-200"
              }`}
            >
              {tab === "all" ? "Alle" : cadenceLabel(tab)}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2.5">
        {tasks.map((task) => {
          const assigneeName =
            task.assigneeId === "any"
              ? "Jeder (schnell zuerst)"
              : members.find((m) => m.id === task.assigneeId)?.name ?? task.assigneeId;

          return (
            <div
              key={task.id}
              className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4 sm:flex-row sm:items-center"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{task.title}</span>
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
                    {cadenceLabel(task.cadence)}
                  </span>
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-emerald-300">
                    {formatReward(task)}
                  </span>
                </div>
                {task.description && (
                  <p className="text-sm text-slate-400">{task.description}</p>
                )}
                <p className="text-xs text-slate-500">
                  Zuständig: {assigneeName} · Status:{" "}
                  {task.status === "open"
                    ? "Offen"
                    : task.status === "pending_approval"
                    ? "Wartet auf Eltern-Freigabe"
                    : "Freigegeben & gutgeschrieben"}
                </p>
              </div>

              <div className="flex shrink-0 flex-wrap gap-2">
                {task.status === "open" && (
                  <button
                    type="button"
                    onClick={() => onMarkCompleted(task.id)}
                    className="rounded-lg bg-emerald-500 px-3 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
                  >
                    Erledigt melden
                  </button>
                )}
                {task.status === "pending_approval" && isParent && (
                  <button
                    type="button"
                    onClick={() => onApprove(task.id)}
                    className="rounded-lg bg-amber-400 px-3 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-300"
                  >
                    Freigeben &amp; gutschreiben
                  </button>
                )}
                {task.status !== "open" && isParent && (
                  <button
                    type="button"
                    onClick={() => onReopen(task.id)}
                    className="rounded-lg bg-slate-800 px-3 py-2 text-sm text-slate-300 hover:bg-slate-700"
                  >
                    Neu öffnen
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}