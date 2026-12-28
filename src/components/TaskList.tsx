"use client";

import { useMemo, useState } from "react";
import { cadenceLabel } from "@/lib/householdFormat";
import { isCustomTaskDueOnDate } from "@/lib/taskCadenceReset";
import type { Cadence, ChoreTask, FamilyMember } from "@/types/household";

type TaskSortMode = "default" | "due_date" | "open_for_all" | "name";

type TaskListProps = {
  tasks: ChoreTask[];
  members: FamilyMember[];
  filterCadence: Cadence | "all";
  isParent: boolean;
  onFilterChange: (cadence: Cadence | "all") => void;
  onMarkCompleted: (taskId: string) => void;
  onApprove: (taskId: string) => void;
  onReopen: (taskId: string) => void;
  onEditTask: (task: ChoreTask) => void;
  onSkipToday?: (taskId: string) => void;
  onUnskipToday?: (taskId: string) => void;
};

type TaskWithOpenMeta = ChoreTask & {
  openForAll?: boolean;
  assigneeIds?: string[] | null;
};

const CADENCE_META: Record<
  Cadence | "all",
  {
    label: string;
    hint?: string;
    badgeClass: string;
  }
> = {
  all: {
    label: "Alles",
    badgeClass: "text-slate-200",
  },
  daily: {
    label: "Heute dran",
    hint: "muss heute fertig werden (inkl. fälliger Extras)",
    badgeClass: "text-emerald-300",
  },
  custom: {
    label: "Intervall",
    hint: "z. B. alle 2 oder alle 14 Tage",
    badgeClass: "text-cyan-300",
  },
  weekly: {
    label: "Diese Woche",
    hint: "Zeit bis Ende der Woche",
    badgeClass: "text-sky-300",
  },
  monthly: {
    label: "Diesen Monat",
    hint: "große Mission für den Monat",
    badgeClass: "text-amber-300",
  },
  once: {
    label: "Einmalig / Extra",
    hint: "nur dieses eine Mal",
    badgeClass: "text-purple-300",
  },
};

const CADENCE_ORDER: Cadence[] = [
  "daily",
  "custom",
  "weekly",
  "monthly",
  "once",
];

const STATUS_BADGE: Record<
  ChoreTask["status"],
  { label: string; className: string }
> = {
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

function getTodayIsoDate(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function normalizeDueDateKey(dueDate?: string): string | null {
  if (!dueDate) return null;
  const trimmed = dueDate.trim();
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
  if (match) return match[1];
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10);
}

function isDueOnceTodayOrOverdue(task: ChoreTask, todayKey: string): boolean {
  if (task.cadence !== "once" || task.status === "approved") return false;
  const dueKey = normalizeDueDateKey(task.dueDate);
  if (!dueKey) return false;
  return dueKey <= todayKey;
}

function getDueBadge(
  task: ChoreTask,
  todayKey: string
): { label: string; className: string; isOverdue: boolean; rank: number } | null {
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
      rank: 3,
    };
  }

  if (key < todayKey) {
    return {
      label: `Überfällig (${formatted})`,
      className: "bg-rose-500/20 text-rose-300 border border-rose-500/30",
      isOverdue: true,
      rank: 0,
    };
  }

  if (key === todayKey) {
    return {
      label: "Heute fällig",
      className: "bg-amber-500/20 text-amber-300 border border-amber-500/30",
      isOverdue: false,
      rank: 1,
    };
  }

  return {
    label: `Bis ${formatted}`,
    className: "bg-violet-500/15 text-violet-300",
    isOverdue: false,
    rank: 2,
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

function isOpenForAll(task: ChoreTask): boolean {
  const candidate = task as TaskWithOpenMeta;
  if (candidate.openForAll === true) return true;
  if (!task.assigneeId || task.assigneeId === "any") return true;
  if (Array.isArray(candidate.assigneeIds) && candidate.assigneeIds.length === 0) {
    return true;
  }
  return false;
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
  onSkipToday,
  onUnskipToday,
}: TaskListProps) {
  const [sortMode, setSortMode] = useState<TaskSortMode>("default");
  const now = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => getTodayIsoDate(), []);

  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members]
  );

  function findMember(id?: string) {
    if (!id || id === "any") return undefined;
    return memberMap.get(id);
  }

  function memberName(task: ChoreTask) {
    if (isOpenForAll(task)) return "Alle";
    if (!task.assigneeId) return "—";
    return findMember(task.assigneeId)?.name ?? task.assigneeId;
  }

  const sortedTasks = useMemo(() => {
    const copy = [...tasks];
    copy.sort((a, b) => {
      const aSkipped =
        (a.cadence === "daily" || a.cadence === "custom") &&
        a.skippedDate === todayKey;
      const bSkipped =
        (b.cadence === "daily" || b.cadence === "custom") &&
        b.skippedDate === todayKey;
      if (aSkipped !== bSkipped) return aSkipped ? 1 : -1;

      const statusDiff = getStatusPriority(a.status) - getStatusPriority(b.status);
      if (statusDiff !== 0) return statusDiff;

      if (filterCadence === "all") {
        const cadenceDiff =
          getCadencePriority(a.cadence) - getCadencePriority(b.cadence);
        if (cadenceDiff !== 0) return cadenceDiff;
      }

      if (sortMode === "due_date") {
        const aKey = normalizeDueDateKey(a.dueDate);
        const bKey = normalizeDueDateKey(b.dueDate);
        if (aKey && bKey && aKey !== bKey) return aKey.localeCompare(bKey);
        if (aKey && !bKey) return -1;
        if (!aKey && bKey) return 1;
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
        const aDue = getDueBadge(a, todayKey);
        const bDue = getDueBadge(b, todayKey);
        if (
          a.status === "open" &&
          b.status === "open" &&
          (aDue?.isOverdue || bDue?.isOverdue)
        ) {
          if (aDue?.isOverdue && !bDue?.isOverdue) return -1;
          if (!aDue?.isOverdue && bDue?.isOverdue) return 1;
        }
        const allDiff = Number(isOpenForAll(b)) - Number(isOpenForAll(a));
        if (allDiff !== 0) return allDiff;
      }

      return a.title.localeCompare(b.title, "de", { sensitivity: "base" });
    });
    return copy;
  }, [tasks, sortMode, filterCadence, todayKey]);

  const groupedTasks = useMemo(() => {
    const isDueOnce = (t: ChoreTask) => isDueOnceTodayOrOverdue(t, todayKey);

    if (filterCadence === "daily") {
      const dueOnceItems = sortedTasks.filter(isDueOnce);
      const dailyItems = sortedTasks.filter((t) => t.cadence === "daily");
      const dueCustomItems = sortedTasks.filter(
        (t) => t.cadence === "custom" && isCustomTaskDueOnDate(t, now)
      );
      const items = [...dueOnceItems, ...dailyItems, ...dueCustomItems];
      const meta = CADENCE_META.daily;
      return items.length > 0
        ? [
            {
              cadence: "daily" as Cadence,
              label: meta.label,
              hint: meta.hint,
              badgeClass: meta.badgeClass,
              items,
            },
          ]
        : [];
    }

    if (filterCadence === "once") {
      const remainingOnce = sortedTasks.filter(
        (t) => t.cadence === "once" && !isDueOnce(t)
      );
      const meta = CADENCE_META.once;
      return remainingOnce.length > 0
        ? [
            {
              cadence: "once" as Cadence,
              label: meta.label,
              hint: meta.hint,
              badgeClass: meta.badgeClass,
              items: remainingOnce,
            },
          ]
        : [];
    }

    const order = filterCadence === "all" ? CADENCE_ORDER : [filterCadence];
    return order
      .map((cadence) => {
        const meta = CADENCE_META[cadence];
        let items: ChoreTask[];

        if (cadence === "daily") {
          const dueOnceItems = sortedTasks.filter(isDueOnce);
          const dailyItems = sortedTasks.filter((t) => t.cadence === "daily");
          items = [...dueOnceItems, ...dailyItems];
        } else if (cadence === "once") {
          items = sortedTasks.filter(
            (t) => t.cadence === "once" && !isDueOnce(t)
          );
        } else {
          items = sortedTasks.filter((t) => t.cadence === cadence);
        }

        return {
          cadence,
          label: meta.label,
          hint: meta.hint,
          badgeClass: meta.badgeClass,
          items,
        };
      })
      .filter((group) => group.items.length > 0);
  }, [sortedTasks, filterCadence, todayKey, now]);

  function renderTaskRow(task: ChoreTask) {
    const badge = STATUS_BADGE[task.status];
    const dueBadge = getDueBadge(task, todayKey);
    const isPinnedDueOnce = isDueOnceTodayOrOverdue(task, todayKey);
    const isCustomDueToday =
      task.cadence === "custom" ? isCustomTaskDueOnDate(task, now) : true;
    const isSkippedToday =
      (task.cadence === "daily" || task.cadence === "custom") &&
      task.skippedDate === todayKey;
    const assignee = findMember(task.assigneeId);
    const isParentAssignee = assignee?.role === "parent";
    const openForAll = isOpenForAll(task);
    const cadenceMeta = CADENCE_META[task.cadence];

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
        className={`flex min-w-0 flex-col justify-between gap-3 overflow-hidden rounded-xl border p-3.5 sm:flex-row sm:items-center ${
          isSkippedToday || !isCustomDueToday
            ? "border-slate-800/80 bg-slate-950/40 opacity-65"
            : dueBadge?.isOverdue && task.status === "open"
              ? "border-rose-500/40 bg-rose-950/20"
              : "border-slate-800 bg-slate-950/70"
        }`}
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-start justify-between gap-2">
            <span className="min-w-0 flex-1 break-words text-sm font-medium text-slate-100">
              {task.title}
            </span>
            <span
              className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${badge.className}`}
            >
              {badge.label}
            </span>
          </div>

          {(isPinnedDueOnce ||
            isSkippedToday ||
            dueBadge ||
            openForAll ||
            (task.cadence === "custom" && !isCustomDueToday)) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {isPinnedDueOnce && filterCadence !== "once" && (
                <span className="whitespace-nowrap rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                  Heute eingeheftet
                </span>
              )}
              {task.cadence === "custom" && !isCustomDueToday && (
                <span className="whitespace-nowrap rounded-full bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-400">
                  Pause im Rhythmus
                </span>
              )}
              {isSkippedToday && (
                <span className="whitespace-nowrap rounded-full bg-slate-700/60 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                  Heute ausgesetzt
                </span>
              )}
              {dueBadge && (
                <span
                  className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${dueBadge.className}`}
                >
                  {dueBadge.label}
                </span>
              )}
              {openForAll && task.status === "open" && !isSkippedToday && (
                <span className="whitespace-nowrap rounded-full bg-sky-500/15 px-2 py-0.5 text-[11px] font-medium text-sky-300">
                  Für alle
                </span>
              )}
            </div>
          )}

          {task.description && (
            <p className="break-words text-xs text-slate-400">
              {task.description}
            </p>
          )}
          <div className="flex flex-wrap gap-3 text-[11px] text-slate-500">
            <span className={cadenceMeta.badgeClass}>
              {cadenceLabel(task.cadence, task.recurrence)}
            </span>
            <span>Zuweisung: {memberName(task)}</span>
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
              <span>
                Erledigt von:{" "}
                {findMember(task.completedById)?.name ?? task.completedById}
              </span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {task.status === "open" && !isSkippedToday && isCustomDueToday && (
            <button
              type="button"
              onClick={() => onMarkCompleted(task.id)}
              className="rounded-lg bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/25"
            >
              {isParent ? "Erledigt melden" : "Geschafft!"}
            </button>
          )}

          {isParent &&
            (task.cadence === "daily" || task.cadence === "custom") &&
            task.status === "open" &&
            !isSkippedToday &&
            onSkipToday && (
              <button
                type="button"
                onClick={() => onSkipToday(task.id)}
                className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
              >
                Heute aussetzen
              </button>
            )}

          {isParent &&
            (task.cadence === "daily" || task.cadence === "custom") &&
            isSkippedToday &&
            onUnskipToday && (
              <button
                type="button"
                onClick={() => onUnskipToday(task.id)}
                className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-500/20"
              >
                Doch heute machen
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
        <h2 className="text-sm font-semibold text-slate-100">
          {isParent ? "Aufgaben" : "Gemeinsame Aufgaben"}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                "all",
                "daily",
                "custom",
                "weekly",
                "monthly",
                "once",
              ] as const
            ).map((cadence) => (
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
                {CADENCE_META[cadence].label}
              </button>
            ))}
          </div>

          <select
            aria-label="Aufgaben sortieren"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as TaskSortMode)}
            className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
          >
            <option value="default">Sortierung: Überfällig + Offen für alle</option>
            <option value="due_date">Sortierung: Deadline (früheste zuerst)</option>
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
                <span
                  className={`text-xs font-semibold tracking-wider uppercase ${group.badgeClass}`}
                >
                  {group.label}
                </span>
                <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] text-slate-400">
                  {group.items.length}
                </span>
                <div className="h-px flex-1 bg-slate-800" />
              </div>
              {!isParent && group.hint && (
                <p className="text-[11px] text-slate-500">{group.hint}</p>
              )}

              <ul className="space-y-2.5">{group.items.map(renderTaskRow)}</ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}