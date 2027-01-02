import type { ChoreTemplate } from "@/data/choreTemplates";
import type { RewardCatalogItem } from "@/data/rewardCatalog";

export type Role = "parent" | "child";

export type Cadence =
  | "daily"
  | "weekdays"
  | "weekly"
  | "monthly"
  | "once"
  | "custom";

export type IntervalUnit = "days" | "weeks";

export interface TaskRecurrence {
  unit: IntervalUnit;
  interval: number;
  anchorDate: string; // YYYY-MM-DD (Europe/Berlin)
}

export type RewardType = "screen_time_min" | "money_eur" | "both";

export type TaskStatus = "open" | "pending_approval" | "approved";

export type RedemptionStatus = "requested" | "fulfilled" | "rejected";

export type ActivityCategory = "task" | "reward" | "system";

export type StreakScheduleMode = "daily" | "weekdays";

export interface ActivityLogEntry {
  id: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  category: ActivityCategory;
  message: string;
}

export type HouseholdMember = FamilyMember;

export interface FamilyMember {
  id: string;
  name: string;
  role: Role;
  avatar: string;
  screenTimeBalanceMin: number;
  moneyBalanceEur: number;
  streakDays: number;
}

export interface TaskStreakConfig {
  enabled: boolean;
  count: number;
  targetDays: number;
  lastApprovedDate?: string;
  scheduleMode?: StreakScheduleMode;
  paused?: boolean;
  pauseReason?: string;
  pausedAt?: string;
  pausedUntil?: string;
  allowEarlyCompletionStreak?: boolean;
}

export interface StreakMilestoneReward {
  rewardType: "screen_time_min" | "money_eur";
  rewardAmount: number;
}

export interface StreakGoal {
  id: string;
  title: string;
  targetDays: number;
  taskId?: string;
  currentCount?: number;
  streakDays?: number;
  rewardType: "money_eur" | "screen_time_min";
  rewardAmount: number;
  active: boolean;
  claimedAt?: string;
  milestones?: number[];
  claimedMilestones?: number[];
  milestoneRewards?: Record<number, StreakMilestoneReward>;
  scheduleMode?: StreakScheduleMode;
  paused?: boolean;
  pauseReason?: string;
  pausedAt?: string;
  pausedUntil?: string;
}

export interface ChoreTask {
  id: string;
  title: string;
  description: string;
  cadence: Cadence;
  recurrence?: TaskRecurrence;
  dueDate?: string;
  skippedDate?: string;
  skippedDates?: string[];
  assigneeId: string | "any";
  rewardType: RewardType;
  screenTimeMin: number;
  moneyEur: number;
  status: TaskStatus;
  completedById?: string;
  approvedById?: string;
  updatedAt: string;
  streak?: TaskStreakConfig;
}

export interface RewardRedemption {
  id: string;
  memberId: string;
  label: string;
  type: "screen_time_min" | "money_eur";
  amount: number;
  status: RedemptionStatus;
  rejectionReason?: string;
  createdAt: string;
}

export type Redemption = RewardRedemption;

export interface WishGoal {
  id: string;
  title: string;
  description?: string;
  imageUrl?: string;
  type: "money_eur" | "screen_time_min";
  targetAmount: number;
  active: boolean;
  updatedAt: string;
}

export interface HouseholdState {
  members: FamilyMember[];
  tasks: ChoreTask[];
  redemptions: RewardRedemption[];
  activityLog?: ActivityLogEntry[];
  customTemplates?: ChoreTemplate[];
  customRewardCatalog?: RewardCatalogItem[];
  hiddenDefaultRewardIds?: string[];
  hiddenTemplateIds?: string[];
  deletedTemplateIds?: string[];
  wishGoals?: WishGoal[];
  wishGoal?: WishGoal | null;
  streakGoals?: StreakGoal[];
  streakPaused?: boolean;
  streakPauseReason?: string;
  streakPausedAt?: string;
  streakPausedUntil?: string;
  streakScheduleMode?: StreakScheduleMode;
}