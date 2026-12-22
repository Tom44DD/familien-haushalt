import type { ChoreTask, StreakScheduleMode } from "@/types/household";

const BERLIN_TZ = "Europe/Berlin";

export interface StreakResetOptions {
  globalPaused?: boolean;
  globalScheduleMode?: StreakScheduleMode;
}

function getBerlinDateParts(isoOrDate: string | Date): {
  year: number;
  month: number;
  day: number;
  weekdayMon0: number;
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

  return {
    year,
    month,
    day,
    weekdayMon0: weekdayMap[weekdayShort] ?? 0,
  };
}

function getPeriodKey(cadence: ChoreTask["cadence"], isoOrDate: string | Date): string | null {
  if (cadence === "once") return null;

  const { year, month, day, weekdayMon0 } = getBerlinDateParts(isoOrDate);

  if (cadence === "daily") {
    return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }

  if (cadence === "weekly") {
    const utcMidnight = new Date(Date.UTC(year, month - 1, day - weekdayMon0));
    const y = utcMidnight.getUTCFullYear();
    const m = String(utcMidnight.getUTCMonth() + 1).padStart(2, "0");
    const d = String(utcMidnight.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  return `${year}-${String(month).padStart(2, "0")}`;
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

    const referenceTime = task.updatedAt || nowIso;
    const lastPeriod = getPeriodKey(task.cadence, referenceTime);
    const currentPeriod = getPeriodKey(task.cadence, now);

    if (!lastPeriod || !currentPeriod || lastPeriod === currentPeriod) {
      return task;
    }

    const isPaused = Boolean(options.globalPaused || task.streak?.paused);
    const scheduleMode: StreakScheduleMode =
      task.streak?.scheduleMode ?? options.globalScheduleMode ?? "daily";
    const skipStreakReset =
      isPaused || (scheduleMode === "weekdays" && isWeekendInBerlin(now));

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