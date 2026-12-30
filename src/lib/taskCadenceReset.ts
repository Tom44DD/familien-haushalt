import type { Cadence, ChoreTask, TaskRecurrence } from "@/types/household";

const BERLIN_TZ = "Europe/Berlin";
const MS_PER_DAY = 86_400_000;

export type StreakResetOptions = {
  isPausedNow?: boolean;
  scheduleMode?: "daily" | "weekdays";
  skippedDates?: string[];
};

export type ApprovalStreakOptions = {
  allowEarlyCompletionStreak?: boolean;
};

type TaskWithSkipArray = ChoreTask & {
  skippedDates?: string[];
  skipped_dates?: string[];
};

function getBerlinParts(date: Date): {
  year: number;
  month: number;
  day: number;
  weekdayIso: number; // 1 = Mo .. 7 = So
} {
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
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
    Sun: 7,
  };

  return {
    year,
    month,
    day,
    weekdayIso: weekdayMap[weekdayShort] ?? 1,
  };
}

export function getBerlinDateKey(date: Date = new Date()): string {
  const { year, month, day } = getBerlinParts(date);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function getIsoWeekKey(date: Date): string {
  const { year, month, day, weekdayIso } = getBerlinParts(date);
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  utcDate.setUTCDate(utcDate.getUTCDate() + (4 - weekdayIso));

  const isoYear = utcDate.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const dayDiff = Math.floor(
    (utcDate.getTime() - yearStart.getTime()) / MS_PER_DAY
  );
  const weekNo = Math.floor(dayDiff / 7) + 1;

  return `${isoYear}-W${String(weekNo).padStart(2, "0")}`;
}

function parseDateKeyToUtcDayIndex(dateKey: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const idx = Math.floor(Date.UTC(year, month - 1, day) / MS_PER_DAY);
  return Number.isFinite(idx) ? idx : null;
}

function utcDayIndexToDateKey(dayIndex: number): string {
  const dt = new Date(dayIndex * MS_PER_DAY);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function isWeekendDayIndex(dayIndex: number): boolean {
  const weekday = new Date(dayIndex * MS_PER_DAY).getUTCDay(); // 0 = So, 6 = Sa
  return weekday === 0 || weekday === 6;
}

export function normalizeTaskRecurrence(
  recurrence: Partial<TaskRecurrence> | undefined,
  fallbackDate: Date = new Date()
): TaskRecurrence {
  const fallbackKey = getBerlinDateKey(fallbackDate);

  const unit = recurrence?.unit === "weeks" ? "weeks" : "days";
  const rawInterval = Math.round(Number(recurrence?.interval));
  const interval = Number.isFinite(rawInterval)
    ? Math.min(365, Math.max(1, rawInterval))
    : 2;

  const anchorDate =
    typeof recurrence?.anchorDate === "string" &&
    parseDateKeyToUtcDayIndex(recurrence.anchorDate) !== null
      ? recurrence.anchorDate.trim()
      : fallbackKey;

  return { unit, interval, anchorDate };
}

export function getCustomIntervalSpanDays(recurrence?: TaskRecurrence): number {
  const rec = normalizeTaskRecurrence(recurrence);
  return rec.unit === "weeks" ? rec.interval * 7 : rec.interval;
}

function getCustomBucketIndex(
  recurrence: TaskRecurrence | undefined,
  dateKey: string,
  fallbackDate: Date = new Date()
): number | null {
  const rec = normalizeTaskRecurrence(recurrence, fallbackDate);
  const anchorIdx = parseDateKeyToUtcDayIndex(rec.anchorDate);
  const targetIdx = parseDateKeyToUtcDayIndex(dateKey);
  if (anchorIdx === null || targetIdx === null) return null;

  const spanDays = getCustomIntervalSpanDays(rec);
  return Math.floor((targetIdx - anchorIdx) / spanDays);
}

export function getCadencePeriodKey(
  cadence: Cadence,
  date: Date,
  recurrence?: TaskRecurrence
): string {
  const { year, month, day } = getBerlinParts(date);
  const pad2 = (n: number) => String(n).padStart(2, "0");
  const dayKey = `${year}-${pad2(month)}-${pad2(day)}`;

  switch (cadence) {
    case "daily":
      return dayKey;
    case "weekly":
      return getIsoWeekKey(date);
    case "monthly":
      return `${year}-${pad2(month)}`;
    case "custom": {
      const rec = normalizeTaskRecurrence(recurrence, date);
      const anchorIdx = parseDateKeyToUtcDayIndex(rec.anchorDate);
      const currentIdx = parseDateKeyToUtcDayIndex(dayKey);
      if (anchorIdx === null || currentIdx === null) {
        return `custom:${rec.unit}:${rec.interval}:${dayKey}`;
      }
      const spanDays = getCustomIntervalSpanDays(rec);
      const bucket = Math.floor((currentIdx - anchorIdx) / spanDays);
      return `custom:${rec.unit}:${rec.interval}:${rec.anchorDate}:b${bucket}`;
    }
    case "once":
    default:
      return "once";
  }
}

export function isCustomTaskDueOnDate(
  task: Pick<ChoreTask, "cadence" | "recurrence">,
  date: Date = new Date()
): boolean {
  if (task.cadence !== "custom") return true;
  const rec = normalizeTaskRecurrence(task.recurrence, date);
  const anchorIdx = parseDateKeyToUtcDayIndex(rec.anchorDate);
  const dayKey = getBerlinDateKey(date);
  const currentIdx = parseDateKeyToUtcDayIndex(dayKey);
  if (anchorIdx === null || currentIdx === null) return true;
  if (currentIdx < anchorIdx) return false;
  const spanDays = getCustomIntervalSpanDays(rec);
  return (currentIdx - anchorIdx) % spanDays === 0;
}

export function isCustomTaskDueOnDateKey(
  task: Pick<ChoreTask, "cadence" | "recurrence">,
  dateKey: string,
  fallbackDate: Date = new Date()
): boolean {
  if (task.cadence !== "custom") return true;
  const rec = normalizeTaskRecurrence(task.recurrence, fallbackDate);
  const anchorIdx = parseDateKeyToUtcDayIndex(rec.anchorDate);
  const targetIdx = parseDateKeyToUtcDayIndex(dateKey);
  if (anchorIdx === null || targetIdx === null) return true;
  if (targetIdx < anchorIdx) return false;
  const spanDays = getCustomIntervalSpanDays(rec);
  return (targetIdx - anchorIdx) % spanDays === 0;
}

export function isApprovedTaskHiddenUntilNextCycle(
  task: ChoreTask,
  now: Date = new Date()
): boolean {
  if (task.status !== "approved") return false;
  if (task.cadence === "once") return false;

  if (task.streak?.lastApprovedDate) {
    const approvedPeriod = getCadencePeriodKey(
      task.cadence,
      new Date(`${task.streak.lastApprovedDate}T12:00:00Z`),
      task.recurrence
    );
    const currentPeriod = getCadencePeriodKey(task.cadence, now, task.recurrence);
    return approvedPeriod === currentPeriod;
  }

  const updatedMs = Date.parse(task.updatedAt);
  if (!Number.isFinite(updatedMs)) return false;

  const approvedPeriod = getCadencePeriodKey(
    task.cadence,
    new Date(updatedMs),
    task.recurrence
  );
  const currentPeriod = getCadencePeriodKey(task.cadence, now, task.recurrence);

  return approvedPeriod === currentPeriod;
}

export function shouldIncrementTaskStreakOnApproval(
  task: ChoreTask,
  approvalDateKey: string,
  now: Date = new Date(),
  options?: ApprovalStreakOptions
): boolean {
  const streak = task.streak;
  if (!streak?.enabled) return false;
  if (streak.lastApprovedDate === approvalDateKey) return false;

  if (task.cadence === "custom") {
    const allowEarly = Boolean(options?.allowEarlyCompletionStreak);
    if (
      !allowEarly &&
      !isCustomTaskDueOnDateKey(task, approvalDateKey, now)
    ) {
      return false;
    }
    if (streak.lastApprovedDate) {
      const lastIdx = parseDateKeyToUtcDayIndex(streak.lastApprovedDate);
      const approvalIdx = parseDateKeyToUtcDayIndex(approvalDateKey);
      const rec = task.recurrence
        ? normalizeTaskRecurrence(task.recurrence, now)
        : undefined;
      const anchorIdx = rec?.anchorDate
        ? parseDateKeyToUtcDayIndex(rec.anchorDate)
        : null;

      const lastBucket = getCustomBucketIndex(
        task.recurrence,
        streak.lastApprovedDate,
        now
      );
      const currentBucket = getCustomBucketIndex(
        task.recurrence,
        approvalDateKey,
        now
      );

      if (
        lastBucket !== null &&
        currentBucket !== null &&
        lastBucket === currentBucket &&
        lastIdx !== null &&
        approvalIdx !== null &&
        (anchorIdx === null || lastIdx >= anchorIdx || approvalIdx >= anchorIdx)
      ) {
        return false;
      }
    }
  }

  return true;
}

export function shouldResetTaskStreakOnDate(
  task: ChoreTask,
  todayKey: string,
  options?: StreakResetOptions
): boolean {
  const streak = task.streak;
  if (!streak?.enabled || (streak.count ?? 0) <= 0) return false;
  if (streak.paused || options?.isPausedNow) return false;

  const taskMeta = task as TaskWithSkipArray;
  const skipSet = new Set<string>(options?.skippedDates ?? []);
  if (task.skippedDate) skipSet.add(task.skippedDate);
  if (Array.isArray(taskMeta.skippedDates)) {
    for (const d of taskMeta.skippedDates) {
      if (typeof d === "string" && d) skipSet.add(d);
    }
  }
  if (Array.isArray(taskMeta.skipped_dates)) {
    for (const d of taskMeta.skipped_dates) {
      if (typeof d === "string" && d) skipSet.add(d);
    }
  }
  if (skipSet.has(todayKey)) return false;

  const lastKey = streak.lastApprovedDate;
  if (!lastKey) return false;

  const lastIdx = parseDateKeyToUtcDayIndex(lastKey);
  const todayIdx = parseDateKeyToUtcDayIndex(todayKey);
  if (lastIdx === null || todayIdx === null || todayIdx <= lastIdx) {
    return false;
  }

  const scheduleMode = streak.scheduleMode ?? options?.scheduleMode ?? "daily";

  if (task.cadence === "daily") {
    for (let idx = lastIdx + 1; idx < todayIdx; idx += 1) {
      if (scheduleMode === "weekdays" && isWeekendDayIndex(idx)) continue;
      const key = utcDayIndexToDateKey(idx);
      if (!skipSet.has(key)) return true;
    }
    return false;
  }

  if (task.cadence === "custom") {
    const spanDays = getCustomIntervalSpanDays(task.recurrence);
    return todayIdx - lastIdx > spanDays;
  }

  return false;
}