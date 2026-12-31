"use client";

import { useState } from "react";
import { cadenceLabel } from "@/lib/householdFormat";
import {
  getBerlinDateKey,
  isCustomTaskDueOnDate,
  isLastDayOfMonth,
  isLastDayOfWeek,
} from "@/lib/taskCadenceReset";
import type { Cadence, ChoreTask, FamilyMember } from "@/types/household";

interface MemberCardsProps {
  members: FamilyMember[];
  tasks?: ChoreTask[];
  activeUserId?: string;
  isParent?: boolean;
  showCompletedOnce?: boolean;
  onMarkCompleted?: (taskId: string) => void;
  onApprove?: (taskId: string) => void;
  onReopen?: (taskId: string) => void;
  onEditTask?: (task: ChoreTask) => void;
  onSkipToday?: (taskId: string) => void;
  onUnskipToday?: (taskId: string) => void;
}

const CADENCE_ORDER: Cadence[] = [
  "daily",
  "custom",
  "weekly",
  "monthly",
  "once",
];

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
    childHint: "muss heute fertig werden (inkl. fälliger Extras)",
    badgeClass: "text-emerald-300",
  },
  custom: {
    adultLabel: "Intervall",
    childLabel: "Rhythmus / Intervall",
    childHint: "z. B. alle 2 Tage oder alle 14 Tage",
    badgeClass: "text-cyan-300",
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

function normalizeDueDateKey(dueDate?: string): string | null {
  if (!dueDate) return null;
  const trimmed = dueDate.trim();
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
  if (match) return match[1];
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return getBerlinDateKey(parsed);
}

function isCompletedOneTimeTask(task: ChoreTask): boolean {
  return task.cadence === "once" && task.status === "approved";
}

function isDueOnceTodayOrOverdue(task: ChoreTask, todayKey: string): boolean {
  if (task.cadence !== "once" || task.status === "approved") return false;
  const dueKey = normalizeDueDateKey(task.dueDate);
  if (!dueKey) return false;
  return dueKey <= todayKey;
}

function isDueCadenceToday(task: ChoreTask, now: Date): boolean {
  if (task.status === "approved") return false;
  if (task.cadence === "weekly") return isLastDayOfWeek(now);
  if (task.cadence === "monthly") return isLastDayOfMonth(now);
  return false;
}

function getDueBadge(
  task: ChoreTask,
  todayKey: string
): { label: string; className: string; isOverdue: boolean } | null {
  if (task.cadence !== "once") return null;
  const key = normalizeDueDateKey(task.dueDate);
  if (!key) return null;

  const [y, m, d] = key.split("-");
  const formatted = `${d}.${m}.${y}`;

  if (task.status === "approved") {
    return {
      label: `Deadline: ${formatted}`,
      className: "bg-slate-800/80 text-slate-400",
      isOverdue: false,
    };
  }

  if (key < todayKey) {
    return {
      label: `Überfällig (${formatted})`,
      className: "bg-rose-500/20 text-rose-300 border border-rose-500/30",
      isOverdue: true,
    };
  }

  if (key === todayKey) {
    return {
      label: "Heute fällig",
      className: "bg-amber-500/20 text-amber-300 border border-amber-500/30",
      isOverdue: false,
    };
  }

  return {
    label: `Bis ${formatted}`,
    className: "bg-violet-500/15 text-violet-300",
    isOverdue: false,
  };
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
  showCompletedOnce = false,
  onMarkCompleted,
  onApprove,
  onReopen,
  onEditTask,
  onSkipToday,
  onUnskipToday,
}: MemberCardsProps) {
  const now = new Date();
  const todayKey = getBerlinDateKey(now);
  const [revealDoneOnceByMember, setRevealDoneOnceByMember] = useState<
    Record<string, boolean>
  >({});

  return (
    <section className="grid gap-4 sm:grid-cols-3">
      {members.map((m) => {
        const isChildCard = m.role === "child";
        const includeDoneOnce =
          showCompletedOnce || Boolean(revealDoneOnceByMember[m.id]);

        const rawMemberTasks = tasks.filter((t) => t.assigneeId === m.id);
        const completedOnceCount = rawMemberTasks.filter(
          isCompletedOneTimeTask
        ).length;

        const memberTasks = rawMemberTasks
          .filter((t) => includeDoneOnce || !isCompletedOneTimeTask(t))
          .sort((a, b) => {
            const aSkipped =
              (a.cadence === "daily" || a.cadence === "custom") &&
              a.skippedDate === todayKey;
            const bSkipped =
              (b.cadence === "daily" || b.cadence === "custom") &&
              b.skippedDate === todayKey;
            if (aSkipped !== bSkipped) return aSkipped ? 1 : -1;

            const aDue =
              isDueOnceTodayOrOverdue(a, todayKey) || isDueCadenceToday(a, now);
            const bDue =
              isDueOnceTodayOrOverdue(b, todayKey) || isDueCadenceToday(b, now);
            if (aDue !== bDue) return aDue ? -1 : 1;

            const aCustomDue =
              a.cadence === "custom" ? isCustomTaskDueOnDate(a, now) : true;
            const bCustomDue =
              b.cadence === "custom" ? isCustomTaskDueOnDate(b, now) : true;
            if (aCustomDue !== bCustomDue) return aCustomDue ? -1 : 1;

            const rankDiff =
              getStatusPriority(a.status) - getStatusPriority(b.status);
            if (rankDiff !== 0) return rankDiff;

            const cadenceDiff =
              getCadencePriority(a.cadence) - getCadencePriority(b.cadence);
            if (cadenceDiff !== 0) return cadenceDiff;

            return a.title.localeCompare(b.title, "de", { sensitivity: "base" });
          });

        const seenTaskIds = new Set<string>();
        const groupedMemberTasks = CADENCE_ORDER.map((cadence) => {
          const meta = CADENCE_META[cadence];
          let items: ChoreTask[];

          if (cadence === "daily") {
            const dueOnceItems = memberTasks.filter((t) =>
              isDueOnceTodayOrOverdue(t, todayKey)
            );
            const duePeriodItems = memberTasks.filter((t) =>
              isDueCadenceToday(t, now)
            );
            const dailyItems = memberTasks.filter((t) => t.cadence === "daily");
            items = [...dueOnceItems, ...duePeriodItems, ...dailyItems];
          } else if (cadence === "once") {
            items = memberTasks.filter(
              (t) =>
                t.cadence === "once" && !isDueOnceTodayOrOverdue(t, todayKey)
            );
          } else if (cadence === "weekly" || cadence === "monthly") {
            items = memberTasks.filter(
              (t) => t.cadence === cadence && !isDueCadenceToday(t, now)
            );
          } else {
            items = memberTasks.filter((t) => t.cadence === cadence);
          }

          const uniqueItems = items.filter((t) => {
            if (seenTaskIds.has(t.id)) return false;
            seenTaskIds.add(t.id);
            return true;
          });

          return {
            cadence,
            label: isChildCard ? meta.childLabel : meta.adultLabel,
            hint: isChildCard ? meta.childHint : undefined,
            labelClass: isChildCard ? meta.badgeClass : "text-slate-400",
            items: uniqueItems,
          };
        }).filter((group) => group.items.length > 0);

        const isActiveCard = activeUserId === m.id;

        return (
          <div
            key={m.id}
            className={`flex min-w-0 flex-col justify-between overflow-hidden rounded-xl border p-4 ${
              isActiveCard
                ? "border-emerald-500/40 bg-slate-900/90"
                : "border-slate-800 bg-slate-900/70"
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate font-semibold text-slate-100">
                  {m.avatar} {m.name}
                </span>
                <span className="shrink-0 rounded bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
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
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-300">
                    {isChildCard
                      ? `Deine Aufgaben (${memberTasks.length})`
                      : `Aufgaben (${memberTasks.length})`}
                  </span>
                  {isParent && completedOnceCount > 0 && !showCompletedOnce && (
                    <button
                      type="button"
                      onClick={() =>
                        setRevealDoneOnceByMember((prev) => ({
                          ...prev,
                          [m.id]: !prev[m.id],
                        }))
                      }
                      className="rounded border border-slate-700/80 px-1.5 py-0.5 text-[10px] text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                    >
                      {includeDoneOnce
                        ? "Erledigte ausblenden"
                        : `Erledigte Extras (${completedOnceCount})`}
                    </button>
                  )}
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
                            const dueBadge = getDueBadge(task, todayKey);
                            const isPinnedToday =
                              isDueOnceTodayOrOverdue(task, todayKey) ||
                              isDueCadenceToday(task, now);
                            const isCustomDueToday =
                              task.cadence === "custom"
                                ? isCustomTaskDueOnDate(task, now)
                                : true;
                            const isSkippedToday =
                              (task.cadence === "daily" ||
                                task.cadence === "custom") &&
                              task.skippedDate === todayKey;

                            return (
                              <li
                                key={task.id}
                                className={`min-w-0 overflow-hidden rounded-lg border p-2.5 ${
                                  isSkippedToday || !isCustomDueToday
                                    ? "border-slate-800/70 bg-slate-950/40 opacity-65"
                                    : dueBadge?.isOverdue &&
                                        task.status === "open"
                                      ? "border-rose-500/40 bg-rose-950/20"
                                      : "border-slate-800/90 bg-slate-950/70"
                                }`}
                              >
                                <div className="flex flex-col gap-1.5">
                                  <div className="flex items-start justify-between gap-2">
                                    <span className="min-w-0 flex-1 break-words text-xs font-medium text-slate-100">
                                      {task.title}
                                    </span>
                                    <span
                                      className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-medium ${badge.className}`}
                                    >
                                      {badge.label}
                                    </span>
                                  </div>

                                  {(isPinnedToday ||
                                    isSkippedToday ||
                                    dueBadge ||
                                    task.cadence === "custom") && (
                                    <div className="flex flex-wrap items-center gap-1">
                                      {task.cadence === "custom" && (
                                        <span className="whitespace-nowrap rounded-full bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-medium text-cyan-300">
                                          {cadenceLabel(
                                            task.cadence,
                                            task.recurrence
                                          )}
                                        </span>
                                      )}
                                      {task.cadence === "custom" &&
                                        !isCustomDueToday && (
                                          <span className="whitespace-nowrap rounded-full bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
                                            Pause im Rhythmus
                                          </span>
                                        )}
                                      {isPinnedToday && (
                                        <span className="whitespace-nowrap rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                                          Heute eingeheftet
                                        </span>
                                      )}
                                      {isSkippedToday && (
                                        <span className="whitespace-nowrap rounded-full bg-slate-700/60 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                                          Ausgesetzt
                                        </span>
                                      )}
                                      {dueBadge && (
                                        <span
                                          className={`whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-medium ${dueBadge.className}`}
                                        >
                                          {dueBadge.label}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>

                                <div className="mt-2 flex flex-wrap gap-1.5">
                                  {task.status === "open" &&
                                    !isSkippedToday &&
                                    isCustomDueToday &&
                                    onMarkCompleted && (
                                      <button
                                        type="button"
                                        onClick={() => onMarkCompleted(task.id)}
                                        className="rounded bg-emerald-500/15 px-2 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/25"
                                      >
                                        {isChildCard ? "Geschafft!" : "Erledigt"}
                                      </button>
                                    )}

                                  {isParent &&
                                    (task.cadence === "daily" ||
                                      task.cadence === "custom") &&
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

                                  {isParent &&
                                    (task.cadence === "daily" ||
                                      task.cadence === "custom") &&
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