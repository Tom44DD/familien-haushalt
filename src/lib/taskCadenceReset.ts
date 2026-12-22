import type { Cadence, ChoreTask } from "@/types/household";

const BERLIN_TZ = "Europe/Berlin";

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

function getIsoWeekKey(date: Date): string {
  const { year, month, day, weekdayIso } = getBerlinParts(date);
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  // Auf den Donnerstag der aktuellen ISO-Woche schieben
  utcDate.setUTCDate(utcDate.getUTCDate() + (4 - weekdayIso));

  const isoYear = utcDate.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const dayDiff = Math.floor(
    (utcDate.getTime() - yearStart.getTime()) / 86_400_000
  );
  const weekNo = Math.floor(dayDiff / 7) + 1;

  return `${isoYear}-W${String(weekNo).padStart(2, "0")}`;
}

export function getCadencePeriodKey(cadence: Cadence, date: Date): string {
  const { year, month, day } = getBerlinParts(date);
  const pad2 = (n: number) => String(n).padStart(2, "0");

  switch (cadence) {
    case "daily":
      return `${year}-${pad2(month)}-${pad2(day)}`;
    case "weekly":
      return getIsoWeekKey(date);
    case "monthly":
      return `${year}-${pad2(month)}`;
    case "once":
    default:
      return "once";
  }
}

export function isApprovedTaskHiddenUntilNextCycle(
  task: ChoreTask,
  now: Date = new Date()
): boolean {
  if (task.status !== "approved") return false;
  if (task.cadence === "once") return false;

  const updatedMs = Date.parse(task.updatedAt);
  if (!Number.isFinite(updatedMs)) return false;

  const approvedPeriod = getCadencePeriodKey(task.cadence, new Date(updatedMs));
  const currentPeriod = getCadencePeriodKey(task.cadence, now);

  return approvedPeriod === currentPeriod;
}