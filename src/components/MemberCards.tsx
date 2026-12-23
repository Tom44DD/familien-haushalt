"use client";

import { useMemo } from "react";
import type { Cadence, ChoreTask, FamilyMember } from "@/types/household";

interface MemberCardsProps {
  members: FamilyMember[];
  tasks?: ChoreTask[];
  activeUserId?: string;
  isParent?: boolean;
  onMarkCompleted?: (taskId: string) => void;
  onApprove?: (taskId: string) => void;
  onReopen?: (taskId: string) => void;
  onEditTask?: (task: ChoreTask) => void;
  onSkipToday?: (taskId: string) => void;
  onUnskipToday?: (taskId: string) => void;
}

const CADENCE_ORDER: Cadence[] = ["daily", "weekly", "monthly", "once"];

const CADENCE_META: Record<
  Cadence,
  {
    adultLabel: string;
    childLabel: string;
    childHint: string;
    badgeClass: string;
  }
> = {
  daily: {
    adultLabel: "Täglich",
    childLabel: "Heute dran",
    childHint: "muss heute fertig werden",
    badgeClass: "text-emerald-300",
  },
  weekly: {
    adultLabel: "Wöchentlich",
    childLabel: "Diese Woche",
    childHint: "Zeit bis Ende der Woche",
    badgeClass: "text-sky-300",
  },
  monthly: {
    adultLabel: "Monatlich",
    childLabel: "Diesen Monat",
    childHint: "große Mission im Monat",
    badgeClass: "text-amber-300",
  },
  once: {
    adultLabel: "Einmalig",
    childLabel: "Einmalig / Extra",
    childHint: "nur dieses eine Mal",
    badgeClass: "text-purple-300",
  },
};

const STATUS_LABEL: Record<
  ChoreTask["status"],
  { label: string; className: string }
> = {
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

function getTodayIsoDate(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function getStatusPriority(status: ChoreTask["status"]): number {
  if (status === "open") return 0;
  if (status === "pending_approval") return 1;
  return 2;
}

function getCadencePriority(cadence: Cadence): number {
  const idx = CADENCE_ORDER.indexOf(cadence);
  return idx === -1 ? CADENCE_ORDER.length : idx;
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
  onSkipToday,
  onUnskipToday,
}: MemberCardsProps) {
  const todayKey = useMemo(() => getTodayIsoDate(), []);

  return (
    <section className="grid gap-4 sm:grid-cols-3">
      {members.map((m) => {
        const isChildCard = m.role === "child";
        const memberTasks = tasks
          .filter((t) => t.assigneeId === m.id)
          .sort((a, b) => {
            const aSkipped = a.cadence === "daily" && a.skippedDate === todayKey;
            const bSkipped = b.cadence === "daily" && b.skippedDate === todayKey;
            if (aSkipped !== bSkipped) return aSkipped ? 1 : -1;

            const rankDiff =
              getStatusPriority(a.status) - getStatusPriority(b.status);
            if (rankDiff !== 0) return rankDiff;

            const cadenceDiff =
              getCadencePriority(a.cadence) - getCadencePriority(b.cadence);
            if (cadenceDiff !== 0) return cadenceDiff;

            return a.title.localeCompare(b.title, "de", { sensitivity: "base" });
          });

        const groupedMemberTasks = CADENCE_ORDER.map((cadence) => {
          const meta = CADENCE_META[cadence];
          return {
            cadence,
            label: isChildCard ? meta.childLabel : meta.adultLabel,
            hint: isChildCard ? meta.childHint : undefined,
            labelClass: isChildCard ? meta.badgeClass : "text-slate-400",
            items: memberTasks.filter((t) => t.cadence === cadence),
          };
        }).filter((group) => group.items.length > 0);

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

              {isChildCard ? (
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
                    {isChildCard
                      ? `Deine Aufgaben (${memberTasks.length})`
                      : `Aufgaben (${memberTasks.length})`}
                  </span>
                </div>

                {memberTasks.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    {isChildCard
                      ? "Gerade nichts offen – super gemacht!"
                      : "Keine zugewiesenen Aufgaben."}
                  </p>
                ) : (
                  <div className="space-y-3">
                    {groupedMemberTasks.map((group) => (
                      <div key={group.cadence} className="space-y-1.5">
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-[10px] font-semibold tracking-wider uppercase ${group.labelClass}`}
                          >
                            {group.label}
                          </span>
                          <span className="rounded bg-slate-800/90 px-1.5 py-0.5 text-[10px] text-slate-400">
                            {group.items.length}
                          </span>
                          <div className="h-px flex-1 bg-slate-800/90" />
                        </div>
                        {group.hint && (
                          <p className="text-[10px] text-slate-500">
                            {group.hint}
                          </p>
                        )}

                        <ul className="space-y-2">
                          {group.items.map((task) => {
                            const badge = STATUS_LABEL[task.status];
                            const isSkippedToday =
                              task.cadence === "daily" &&
                              task.skippedDate === todayKey;

                            return (
                              <li
                                key={task.id}
                                className={`rounded-lg border p-2.5 ${
                                  isSkippedToday
                                    ? "border-slate-800/70 bg-slate-950/40 opacity-65"
                                    : "border-slate-800/90 bg-slate-950/70"
                                }`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <span className="text-xs font-medium text-slate-100">
                                    {task.title}
                                  </span>
                                  <div className="flex shrink-0 items-center gap-1">
                                    {isSkippedToday && (
                                      <span className="rounded-full bg-slate-700/60 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                                        Ausgesetzt
                                      </span>
                                    )}
                                    <span
                                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${badge.className}`}
                                    >
                                      {badge.label}
                                    </span>
                                  </div>
                                </div>

                                <div className="mt-2 flex flex-wrap gap-1.5">
                                  {task.status === "open" &&
                                    !isSkippedToday &&
                                    onMarkCompleted && (
                                      <button
                                        type="button"
                                        onClick={() => onMarkCompleted(task.id)}
                                        className="rounded bg-emerald-500/15 px-2 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/25"
                                      >
                                        {isChildCard ? "Geschafft!" : "Erledigt"}
                                      </button>
                                    )}

                                  {task.cadence === "daily" &&
                                    task.status === "open" &&
                                    !isSkippedToday &&
                                    onSkipToday && (
                                      <button
                                        type="button"
                                        onClick={() => onSkipToday(task.id)}
                                        className="rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
                                      >
                                        Heute aussetzen
                                      </button>
                                    )}

                                  {task.cadence === "daily" &&
                                    isSkippedToday &&
                                    onUnskipToday && (
                                      <button
                                        type="button"
                                        onClick={() => onUnskipToday(task.id)}
                                        className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[11px] font-medium text-amber-300 hover:bg-amber-500/20"
                                      >
                                        Doch heute machen
                                      </button>
                                    )}

                                  {isParent &&
                                    task.status === "pending_approval" &&
                                    onApprove && (
                                      <button
                                        type="button"
                                        onClick={() => onApprove(task.id)}
                                        className="rounded bg-emerald-500 px-2 py-1 text-[11px] font-semibold text-slate-950 hover:bg-emerald-400"
                                      >
                                        Freigeben
                                      </button>
                                    )}

                                  {isParent &&
                                    task.status !== "open" &&
                                    onReopen && (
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
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </section>
  );
}