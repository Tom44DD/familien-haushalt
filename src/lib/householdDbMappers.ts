import { CHORE_TEMPLATES, type ChoreTemplate } from "@/data/choreTemplates";
import type { RewardCatalogItem } from "@/data/rewardCatalog";
import { INITIAL_HOUSEHOLD_STATE } from "@/data/seed";
import type {
  ActivityLogEntry,
  Cadence,
  ChoreTask,
  FamilyMember,
  HouseholdState,
  RedemptionStatus,
  RewardRedemption,
  RewardType,
  StreakGoal,
  StreakScheduleMode,
  TaskRecurrence,
  TaskStreakConfig,
  TaskStatus,
  WishGoal,
} from "@/types/household";

export type MemberRow = {
  id: string;
  name: string;
  role: "parent" | "child";
  avatar: string;
  screen_time_balance_min: number;
  money_balance_eur: number | string;
  streak_days: number;
  sort_order: number;
};

export type TaskRow = {
  id: string;
  title: string;
  description: string;
  cadence: Cadence;
  recurrence?: TaskRecurrence | null;
  due_date?: string | null;
  skipped_date?: string | null;
  skipped_dates?: string[] | null;
  assignee_id: string;
  reward_type: RewardType;
  screen_time_min: number;
  money_eur: number | string;
  status: TaskStatus;
  completed_by_id: string | null;
  approved_by_id: string | null;
  updated_at: string;
  sort_order: number;
  streak?: ChoreTask["streak"];
};

export type RedemptionRow = {
  id: string;
  member_id: string;
  label: string;
  type: "screen_time_min" | "money_eur";
  amount: number | string;
  status: RedemptionStatus;
  rejection_reason?: string | null;
  created_at: string;
};

export type HouseholdPauseMeta = {
  streakPaused?: boolean;
  streakPauseReason?: string;
  streakPausedAt?: string;
  streakPausedUntil?: string;
  streakScheduleMode?: StreakScheduleMode;
};

export type HouseholdStateWithPause = HouseholdState & HouseholdPauseMeta;

type StreakWithPause = TaskStreakConfig & {
  pausedUntil?: string;
};

type TemplateWithRecurrence = ChoreTemplate & {
  recurrence?: TaskRecurrence;
};

export function normalizeRedemptionStatus(value: unknown): RedemptionStatus {
  if (value === "fulfilled" || value === "rejected") return value;
  return "requested";
}

export function normalizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string") continue;
    const trimmed = entry.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

export function normalizeScheduleMode(
  value: unknown
): StreakScheduleMode | undefined {
  if (value === "weekdays" || value === "daily") return value;
  return undefined;
}

function normalizeDateKey(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
  return match ? match[1] : undefined;
}

export function normalizeTaskRecurrence(
  value: unknown,
  fallbackDateKey?: string
): TaskRecurrence | undefined {
  if (!value || typeof value !== "object") return undefined;
  const r = value as Record<string, unknown>;
  const unit: TaskRecurrence["unit"] = r.unit === "weeks" ? "weeks" : "days";
  const rawInterval = Math.round(Number(r.interval));
  const interval = Number.isFinite(rawInterval)
    ? Math.min(365, Math.max(1, rawInterval))
    : 2;
  const anchorDate =
    normalizeDateKey(r.anchorDate ?? r.anchor_date) ??
    fallbackDateKey ??
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Berlin",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());

  return { unit, interval, anchorDate };
}

function normalizeTaskStreak(value: unknown): StreakWithPause | undefined {
  if (!value || typeof value !== "object") return undefined;
  const s = value as Record<string, unknown>;
  const count = Number(s.count);
  const targetDays = Number(s.targetDays);
  const scheduleMode = normalizeScheduleMode(s.scheduleMode);

  return {
    enabled: Boolean(s.enabled),
    count: Number.isFinite(count) ? Math.max(0, Math.round(count)) : 0,
    targetDays: Number.isFinite(targetDays)
      ? Math.max(1, Math.round(targetDays))
      : 7,
    ...(typeof s.lastApprovedDate === "string" && s.lastApprovedDate.trim()
      ? { lastApprovedDate: s.lastApprovedDate.trim() }
      : {}),
    ...(scheduleMode ? { scheduleMode } : {}),
    ...(typeof s.paused === "boolean" ? { paused: s.paused } : {}),
    ...(typeof s.pauseReason === "string" && s.pauseReason.trim()
      ? { pauseReason: s.pauseReason.trim() }
      : {}),
    ...(typeof s.pausedAt === "string" && s.pausedAt.trim()
      ? { pausedAt: s.pausedAt.trim() }
      : {}),
    ...(typeof s.pausedUntil === "string" && s.pausedUntil.trim()
      ? { pausedUntil: s.pausedUntil.trim() }
      : {}),
  };
}

export function normalizeActivityLog(value: unknown): ActivityLogEntry[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (entry): entry is Record<string, unknown> =>
        Boolean(entry && typeof entry === "object")
    )
    .map((entry, idx): ActivityLogEntry => ({
      id: typeof entry.id === "string" ? entry.id : `log-${idx}`,
      timestamp:
        typeof entry.timestamp === "string"
          ? entry.timestamp
          : new Date().toISOString(),
      actorId: typeof entry.actorId === "string" ? entry.actorId : "system",
      actorName:
        typeof entry.actorName === "string" ? entry.actorName : "System",
      category:
        entry.category === "task" ||
        entry.category === "reward" ||
        entry.category === "system"
          ? entry.category
          : "system",
      message: typeof entry.message === "string" ? entry.message : "",
    }))
    .slice(0, 50);
}

function normalizeTemplateArea(value: unknown): ChoreTemplate["area"] {
  if (typeof value === "string") {
    const match = CHORE_TEMPLATES.find((t) => t.area === value);
    if (match) return match.area;
  }
  return CHORE_TEMPLATES[0]?.area ?? "Zimmer";
}

export function normalizeCustomTemplates(
  value: unknown,
  deletedIds?: Set<string>
): ChoreTemplate[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (tpl): tpl is Record<string, unknown> =>
        Boolean(tpl && typeof tpl === "object")
    )
    .map((tpl, idx): TemplateWithRecurrence => {
      const rewardType: RewardType =
        tpl.rewardType === "money_eur" || tpl.rewardType === "both"
          ? tpl.rewardType
          : "screen_time_min";
      const cadence: Cadence =
        tpl.cadence === "once" ||
        tpl.cadence === "daily" ||
        tpl.cadence === "monthly" ||
        tpl.cadence === "custom"
          ? tpl.cadence
          : "weekly";
      const rawMin = Number(tpl.screenTimeMin);
      const rawEur = Number(tpl.moneyEur);
      const recurrence =
        cadence === "custom"
          ? normalizeTaskRecurrence(tpl.recurrence)
          : undefined;

      return {
        id:
          typeof tpl.id === "string" && tpl.id.trim()
            ? tpl.id
            : `tpl-custom-${idx}`,
        title: typeof tpl.title === "string" ? tpl.title.trim() : "",
        description:
          typeof tpl.description === "string" ? tpl.description.trim() : "",
        area: normalizeTemplateArea(tpl.area),
        cadence,
        ...(recurrence ? { recurrence } : {}),
        assigneeId:
          typeof tpl.assigneeId === "string" && tpl.assigneeId.trim()
            ? tpl.assigneeId
            : "any",
        rewardType,
        screenTimeMin: Number.isFinite(rawMin)
          ? Math.max(0, Math.round(rawMin))
          : 0,
        moneyEur: Number.isFinite(rawEur)
          ? Math.max(0, Number(rawEur.toFixed(2)))
          : 0,
      };
    })
    .filter(
      (tpl) => tpl.title.length > 0 && !(deletedIds && deletedIds.has(tpl.id))
    );
}

export function createEmptyHouseholdState(): HouseholdState {
  return {
    ...INITIAL_HOUSEHOLD_STATE,
    customTemplates: [],
    customRewardCatalog: [],
    hiddenDefaultRewardIds: [],
    hiddenTemplateIds: [],
    deletedTemplateIds: [],
    wishGoals: [],
    wishGoal: null,
    streakGoals: [],
  };
}

export function mapRowsToHouseholdState(params: {
  memberRows: MemberRow[];
  taskRows: TaskRow[];
  redemptionRows: RedemptionRow[];
  activityLog: ActivityLogEntry[];
  customTemplates: ChoreTemplate[];
  customRewardCatalog: RewardCatalogItem[];
  hiddenDefaultRewardIds: string[];
  hiddenTemplateIds: string[];
  deletedTemplateIds: string[];
  wishGoals: WishGoal[];
  streakGoals: StreakGoal[];
  pauseMeta?: HouseholdPauseMeta;
}): HouseholdState {
  const {
    memberRows,
    taskRows,
    redemptionRows,
    activityLog,
    customTemplates,
    customRewardCatalog,
    hiddenDefaultRewardIds,
    hiddenTemplateIds,
    deletedTemplateIds,
    wishGoals,
    streakGoals,
    pauseMeta,
  } = params;

  const fallbackIso = new Date(0).toISOString();

  const members: FamilyMember[] = memberRows.map((m) => ({
    id: m.id,
    name: m.name,
    role: m.role,
    avatar: m.avatar,
    screenTimeBalanceMin: Number(m.screen_time_balance_min) || 0,
    moneyBalanceEur: Number(m.money_balance_eur) || 0,
    streakDays: Number(m.streak_days) || 0,
  }));

  const tasks: ChoreTask[] = taskRows.map((t) => {
    const normalizedStreak = normalizeTaskStreak(t.streak);
    const updatedAt =
      typeof t.updated_at === "string" && t.updated_at.trim()
        ? t.updated_at
        : fallbackIso;

    const cadence: Cadence =
      t.cadence === "once" ||
      t.cadence === "daily" ||
      t.cadence === "weekly" ||
      t.cadence === "monthly" ||
      t.cadence === "custom"
        ? t.cadence
        : "weekly";

    const dueDate =
      typeof t.due_date === "string" && t.due_date.trim()
        ? t.due_date.trim()
        : undefined;

    const recurrence =
      cadence === "custom"
        ? normalizeTaskRecurrence(t.recurrence, dueDate)
        : undefined;

    const skippedDate =
      typeof t.skipped_date === "string" && t.skipped_date.trim()
        ? t.skipped_date.trim()
        : undefined;
    const skippedDates = normalizeStringArray(t.skipped_dates);
    if (skippedDate && !skippedDates.includes(skippedDate)) {
      skippedDates.push(skippedDate);
    }

    return {
      id: t.id,
      title: t.title,
      description: t.description ?? "",
      cadence,
      ...(recurrence ? { recurrence } : {}),
      ...(dueDate ? { dueDate } : {}),
      ...(skippedDate ? { skippedDate } : {}),
      ...(skippedDates.length > 0 ? { skippedDates } : {}),
      assigneeId: t.assignee_id,
      rewardType: t.reward_type,
      screenTimeMin: Number(t.screen_time_min) || 0,
      moneyEur: Number(t.money_eur) || 0,
      status: t.status,
      completedById: t.completed_by_id ?? undefined,
      approvedById: t.approved_by_id ?? undefined,
      updatedAt,
      ...(normalizedStreak ? { streak: normalizedStreak } : {}),
    } as ChoreTask;
  });

  const redemptions: RewardRedemption[] = redemptionRows.map((r) => ({
    id: r.id,
    memberId: r.member_id,
    label: r.label,
    type: r.type,
    amount: Number(r.amount) || 0,
    status: normalizeRedemptionStatus(r.status),
    rejection_reason: undefined,
    rejectionReason: r.rejection_reason ?? undefined,
    createdAt: r.created_at,
  }));

  const hasExplicitPauseState = pauseMeta?.streakPaused !== undefined;

  return {
    members,
    tasks,
    redemptions,
    activityLog,
    customTemplates,
    customRewardCatalog,
    hiddenDefaultRewardIds,
    hiddenTemplateIds,
    deletedTemplateIds,
    wishGoals,
    wishGoal: wishGoals.find((g) => g.active) ?? wishGoals[0] ?? null,
    streakGoals,
    ...(hasExplicitPauseState
      ? {
          streakPaused: Boolean(pauseMeta?.streakPaused),
          streakPauseReason: pauseMeta?.streakPaused
            ? pauseMeta.streakPauseReason
            : undefined,
          streakPausedAt: pauseMeta?.streakPaused
            ? pauseMeta.streakPausedAt
            : undefined,
          streakPausedUntil: pauseMeta?.streakPaused
            ? pauseMeta.streakPausedUntil
            : undefined,
        }
      : {
          ...(pauseMeta?.streakPauseReason
            ? { streakPauseReason: pauseMeta.streakPauseReason }
            : {}),
          ...(pauseMeta?.streakPausedAt
            ? { streakPausedAt: pauseMeta.streakPausedAt }
            : {}),
          ...(pauseMeta?.streakPausedUntil
            ? { streakPausedUntil: pauseMeta.streakPausedUntil }
            : {}),
        }),
    ...(pauseMeta?.streakScheduleMode
      ? { streakScheduleMode: pauseMeta.streakScheduleMode }
      : {}),
  } as HouseholdState;
}