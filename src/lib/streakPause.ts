import type { RewardType, StreakGoal, StreakScheduleMode } from "@/types/household";

export type StreakRewardType = Extract<RewardType, "screen_time_min" | "money_eur">;

export interface StreakMilestoneReward {
  rewardType: StreakRewardType;
  rewardAmount: number;
}

export type StreakGoalWithMilestones = StreakGoal & {
  rewardType: StreakRewardType;
  milestones?: number[];
  claimedMilestones?: number[];
  milestoneRewards?: Record<number, StreakMilestoneReward>;
  scheduleMode?: StreakScheduleMode;
  paused?: boolean;
  pauseReason?: string;
  pausedAt?: string;
  pausedUntil?: string; // YYYY-MM-DD (Europe/Berlin)
};

export function getBerlinTodayKey(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function isValidDateKey(dateKey: string | undefined): dateKey is string {
  if (!dateKey) return false;
  return /^\d{4}-\d{2}-\d{2}$/.test(dateKey);
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  if (!isValidDateKey(dateKey)) return dateKey;
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function formatDateDe(dateKey?: string): string {
  if (!dateKey) return "";
  const [y, m, d] = dateKey.split("-");
  if (!y || !m || !d) return dateKey;
  return `${d}.${m}.${y}`;
}

export function isPauseActive(
  paused: boolean | undefined,
  pausedUntil: string | undefined,
  todayKey = getBerlinTodayKey()
): boolean {
  if (!paused) return false;
  if (!pausedUntil) return true;
  if (!isValidDateKey(pausedUntil)) return true;
  return todayKey <= pausedUntil;
}