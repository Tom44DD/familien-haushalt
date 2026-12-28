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

type TaskWithSkipMeta = ChoreTask & {
  skippedDates?: string[];
};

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

function wasSkippedInPreviousPeriod(
  task: TaskWithSkipMeta,
  referenceTime: string,
  now: Date
): boolean {
  if (task.cadence !== "daily" && task.cadence !== "custom") return false;

  const refDate = new Date(referenceTime);
  if (!Number.isFinite(refDate.getTime())) return false;

  const refKey = getBerlinDateParts(refDate).dateKey;
  const nowKey = getBerlinDateParts(now).dateKey;
  const skipSet = new Set<string>(
    Array.isArray(task.skippedDates) ? task.skippedDates : []
  );
  if (task.skippedDate) {
    skipSet.add(task.skippedDate);
  }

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
  let resetCount = 0;

  const nextTasks = tasks.map((task) => {
    if (task.cadence === "once" || task.status === "open") {
      return task;
    }

    if (task.cadence === "custom" && !isCustomTaskDueOnDate(task, now)) {
      return task;
    }

    const referenceTime = task.updatedAt || nowIso;
    const lastPeriod = getPeriodKey(task, referenceTime);
    const currentPeriod = getPeriodKey(task, now);

    if (!lastPeriod || !currentPeriod || lastPeriod === currentPeriod) {
      return task;
    }

    const taskWithSkip = task as TaskWithSkipMeta;
    const isPaused = Boolean(options.globalPaused || task.streak?.paused);
    const skippedInGap = wasSkippedInPreviousPeriod(
      taskWithSkip,
      referenceTime,
      now
    );
    const scheduleMode: StreakScheduleMode =
      task.streak?.scheduleMode ?? options.globalScheduleMode ?? "daily";
    const skipStreakReset =
      isPaused ||
      skippedInGap ||
      (scheduleMode === "weekdays" && isWeekendInBerlin(now));

    resetCount += 1;
    return {
      ...task,
      status: "open" as const,
      completedById: undefined,
      approvedById: undefined,
      updatedAt: nowIso,
      streak: task.streak
        ? {
            ...task.streak,
            count: skipStreakReset ? task.streak.count : 0,
            paused: isPaused ? true : task.streak.paused,
            scheduleMode,
          }
        : undefined,
    };
  });

  return { tasks: nextTasks, resetCount };
}