import {
  getCadencePeriodKey,
  isCustomTaskDueOnDate,
} from "@/lib/taskCadenceReset";
import type { ChoreTask, StreakScheduleMode } from "@/types/household";

const BERLIN_TZ = "Europe/Berlin";

export interface StreakResetOptions {
  globalPaused?: boolean;
  globalScheduleMode?: StreakScheduleMode;
}

type TaskWithMeta = ChoreTask & {
  skippedDates?: string[];
  skipped_dates?: string[];
  skipped_date?: string | null;
  streak?: ChoreTask["streak"] & {
    lastApprovedDate?: string;
    lastResetPeriodKey?: string;
  };
};

function normalizeDateKey(input?: string | null): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
  if (match) return match[1];
  const parsed = new Date(trimmed);
  if (!Number.isFinite(parsed.getTime())) return null;
  return getBerlinDateParts(parsed).dateKey;
}

function getBerlinDateParts(isoOrDate: string | Date): {
  year: number;
  month: number;
  day: number;
  weekdayMon0: number;
  dateKey: string;
} {
  const date = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: BERLIN_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  });

  const parts = formatter.formatToParts(date);
  const year = Number(parts.find((p) => p.type === "year")?.value ?? "1970");
  const month = Number(parts.find((p) => p.type === "month")?.value ?? "1");
  const day = Number(parts.find((p) => p.type === "day")?.value ?? "1");
  const weekdayShort = parts.find((p) => p.type === "weekday")?.value ?? "Mon";

  const weekdayMap: Record<string, number> = {
    Mon: 0,
    Tue: 1,
    Wed: 2,
    Thu: 3,
    Fri: 4,
    Sat: 5,
    Sun: 6,
  };

  const pad = (n: number) => String(n).padStart(2, "0");

  return {
    year,
    month,
    day,
    weekdayMon0: weekdayMap[weekdayShort] ?? 0,
    dateKey: `${year}-${pad(month)}-${pad(day)}`,
  };
}

function getPeriodKey(
  task: ChoreTask,
  isoOrDate: string | Date
): string | null {
  if (task.cadence === "once") return null;
  const date = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  if (!Number.isFinite(date.getTime())) return null;
  return getCadencePeriodKey(task.cadence, date, task.recurrence);
}

function collectSkipDates(task: TaskWithMeta): Set<string> {
  const skipSet = new Set<string>();
  for (const list of [task.skippedDates, task.skipped_dates]) {
    if (Array.isArray(list)) {
      for (const d of list) {
        const key = typeof d === "string" ? normalizeDateKey(d) : null;
        if (key) skipSet.add(key);
      }
    }
  }
  const singleKey = normalizeDateKey(task.skippedDate ?? task.skipped_date);
  if (singleKey) skipSet.add(singleKey);
  return skipSet;
}

function wasSkippedInPreviousPeriod(
  task: TaskWithMeta,
  referenceTime: string,
  now: Date
): boolean {
  if (task.cadence !== "daily" && task.cadence !== "custom") return false;

  const refDate = new Date(referenceTime);
  if (!Number.isFinite(refDate.getTime())) return false;

  const refKey = getBerlinDateParts(refDate).dateKey;
  const nowKey = getBerlinDateParts(now).dateKey;
  const skipSet = collectSkipDates(task);

  for (const key of skipSet) {
    if (key >= refKey && key < nowKey) {
      return true;
    }
  }
  return false;
}

export function isWeekendInBerlin(now: Date = new Date()): boolean {
  const { weekdayMon0 } = getBerlinDateParts(now);
  return weekdayMon0 >= 5; // 5 = Sa, 6 = So
}

export function shouldResetStreakForTask(
  task: ChoreTask,
  now: Date = new Date(),
  options: StreakResetOptions = {}
): boolean {
  if (!task.streak?.enabled) return false;
  if (options.globalPaused || task.streak.paused) return false;

  const scheduleMode: StreakScheduleMode =
    task.streak.scheduleMode ?? options.globalScheduleMode ?? "daily";

  if (scheduleMode === "weekdays" && isWeekendInBerlin(now)) {
    return false;
  }

  return true;
}

export function applyDueChoreResets(
  tasks: ChoreTask[],
  now: Date = new Date(),
  options: StreakResetOptions = {}
): { tasks: ChoreTask[]; resetCount: number } {
  const nowIso = now.toISOString();
  const nowKey = getBerlinDateParts(now).dateKey;
  let resetCount = 0;

  const nextTasks = tasks.map((rawTask) => {
    const task = rawTask as TaskWithMeta;
    if (task.cadence === "once" || task.status === "open") {
      return rawTask;
    }

    if (task.cadence === "custom" && !isCustomTaskDueOnDate(task, now)) {
      return rawTask;
    }

    const referenceTime = task.updatedAt || nowIso;
    const lastPeriod = getPeriodKey(task, referenceTime);
    const currentPeriod = getPeriodKey(task, now);

    if (!lastPeriod || !currentPeriod || lastPeriod === currentPeriod) {
      return rawTask;
    }

    const streak = task.streak;
    const alreadyResetInCurrentPeriod =
      Boolean(streak?.lastResetPeriodKey) &&
      streak?.lastResetPeriodKey === currentPeriod;

    const lastApprovedKey = normalizeDateKey(streak?.lastApprovedDate);
    const approvedTodayOrLater =
      Boolean(lastApprovedKey) && String(lastApprovedKey) >= nowKey;

    const isPaused = Boolean(options.globalPaused || streak?.paused);
    const skippedInGap = wasSkippedInPreviousPeriod(task, referenceTime, now);
    const scheduleMode: StreakScheduleMode =
      streak?.scheduleMode ?? options.globalScheduleMode ?? "daily";

    const lastApprovedPeriod = lastApprovedKey
      ? getPeriodKey(task, new Date(`${lastApprovedKey}T12:00:00Z`))
      : null;

    const wasApprovedInLastPeriod =
      task.status === "approved" ||
      (lastApprovedPeriod !== null && lastApprovedPeriod === lastPeriod);

    const skipStreakReset =
      isPaused ||
      skippedInGap ||
      alreadyResetInCurrentPeriod ||
      approvedTodayOrLater ||
      !wasApprovedInLastPeriod ||
      (scheduleMode === "weekdays" && isWeekendInBerlin(now));

    resetCount += 1;
    return {
      ...rawTask,
      status: "open" as const,
      completedById: undefined,
      approvedById: undefined,
      updatedAt: nowIso,
      streak: streak
        ? {
            ...streak,
            count: skipStreakReset ? streak.count : 0,
            paused: isPaused ? true : streak.paused,
            scheduleMode,
            lastResetPeriodKey: currentPeriod,
          }
        : undefined,
    };
  });

  return { tasks: nextTasks, resetCount };
}