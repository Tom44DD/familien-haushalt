"use client";

import { ChoreTask, HouseholdMember } from "@/types/household";

interface MemberCardsProps {
  members: HouseholdMember[];
  tasks?: ChoreTask[];
  activeUserId?: string;
  isParent?: boolean;
  onMarkCompleted?: (taskId: string) => void;
  onApprove?: (taskId: string) => void;
  onReopen?: (taskId: string) => void;
  onEditTask?: (task: ChoreTask) => void;
}

const STATUS_LABEL: Record<ChoreTask["status"], { label: string; className: string }> = {
  open: { label: "Offen", className: "bg-slate-800 text-slate-200" },
  pending_approval: {
    label: "Freigabe",
    className: "bg-amber-500/20 text-amber-300",
  },
  approved: {
    label: "Erledigt",
    className: "bg-emerald-500/20 text-emerald-300",
  },
};

function getStatusPriority(status: ChoreTask["status"]): number {
  if (status === "open") return 0;
  if (status === "pending_approval") return 1;
  return 2;
}

function formatEur(value: number): string {
  return new Intl.NumberFormat("de-DE", {
    style: "currency",
    currency: "EUR",
  }).format(value);
}

export function MemberCards({
  members,
  tasks = [],
  activeUserId,
  isParent = false,
  onMarkCompleted,
  onApprove,
  onReopen,
  onEditTask,
}: MemberCardsProps) {
  return (
    <section className="grid gap-4 sm:grid-cols-3">
      {members.map((m) => {
        const memberTasks = tasks
          .filter((t) => t.assigneeId === m.id)
          .sort((a, b) => {
            const rankDiff = getStatusPriority(a.status) - getStatusPriority(b.status);
            if (rankDiff !== 0) return rankDiff;
            return a.title.localeCompare(b.title, "de", { sensitivity: "base" });
          });

        const isActiveCard = activeUserId === m.id;

        return (
          <div
            key={m.id}
            className={`flex flex-col justify-between rounded-xl border p-4 ${
              isActiveCard
                ? "border-emerald-500/40 bg-slate-900/90"
                : "border-slate-800 bg-slate-900/70"
            }`}
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-100">
                  {m.avatar} {m.name}
                </span>
                <span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
                  {m.role === "parent" ? "Eltern" : "Kind"}
                </span>
              </div>

              {m.role === "child" ? (
                <div className="mt-3 space-y-1 text-sm">
                  <p className="font-medium text-emerald-400">
                    Spielzeit-Konto: {m.screenTimeBalanceMin} Min.
                  </p>
                  <p className="font-medium text-amber-300">
                    Bonus-Geld: {formatEur(m.moneyBalanceEur)}
                  </p>
                  <p className="text-slate-400">Streak: {m.streakDays} Tage</p>
                </div>
              ) : (
                <p className="mt-3 text-xs text-slate-400">
                  Kann Aufgaben freigeben, neue To-Dos anlegen und Einlösungen
                  bestätigen. Kein eigenes Konto.
                </p>
              )}

              <div className="mt-4 border-t border-slate-800/80 pt-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-300">
                    Aufgaben ({memberTasks.length})
                  </span>
                </div>

                {memberTasks.length === 0 ? (
                  <p className="text-xs text-slate-500">Keine zugewiesenen Aufgaben.</p>
                ) : (
                  <ul className="space-y-2">
                    {memberTasks.map((task) => {
                      const badge = STATUS_LABEL[task.status];
                      return (
                        <li
                          key={task.id}
                          className="rounded-lg border border-slate-800/90 bg-slate-950/70 p-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-medium text-slate-100">
                              {task.title}
                            </span>
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                          </div>

                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {task.status === "open" && onMarkCompleted && (
                              <button
                                type="button"
                                onClick={() => onMarkCompleted(task.id)}
                                className="rounded bg-emerald-500/15 px-2 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/25"
                              >
                                Erledigt
                              </button>
                            )}

                            {isParent && task.status === "pending_approval" && onApprove && (
                              <button
                                type="button"
                                onClick={() => onApprove(task.id)}
                                className="rounded bg-emerald-500 px-2 py-1 text-[11px] font-semibold text-slate-950 hover:bg-emerald-400"
                              >
                                Freigeben
                              </button>
                            )}

                            {isParent && task.status !== "open" && onReopen && (
                              <button
                                type="button"
                                onClick={() => onReopen(task.id)}
                                className="rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
                              >
                                Neu öffnen
                              </button>
                            )}

                            {isParent && onEditTask && (
                              <button
                                type="button"
                                onClick={() => onEditTask(task)}
                                className="rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-800"
                              >
                                Bearbeiten
                              </button>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </section>
  );
}