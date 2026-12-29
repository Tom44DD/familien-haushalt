import { CHORE_TEMPLATES, type ChoreTemplate } from "@/data/choreTemplates";
import type { RewardCatalogItem } from "@/data/rewardCatalog";
import {
  Cadence,
  ChoreTask,
  HouseholdState,
  StreakGoal,
  StreakScheduleMode,
  TaskRecurrence,
  WishGoal,
} from "@/types/household";

type StreakMilestoneRewardRecord = Record<
  number,
  { rewardType: "screen_time_min" | "money_eur"; rewardAmount: number }
>;

type StreakGoalSanitized = StreakGoal & {
  milestones?: number[];
  claimedMilestones?: number[];
  milestoneRewards?: StreakMilestoneRewardRecord;
  scheduleMode?: StreakScheduleMode;
  paused?: boolean;
  pauseReason?: string;
  pausedAt?: string;
  pausedUntil?: string;
};

type TaskWithSkipMeta = ChoreTask & {
  skippedDates?: string[];
};

export function formatReward(task: ChoreTask): string {
  const parts: string[] = [];
  if (task.rewardType === "screen_time_min" || task.rewardType === "both") {
    if (task.screenTimeMin > 0) parts.push(`+${task.screenTimeMin} Min. Spielzeit`);
  }
  if (task.rewardType === "money_eur" || task.rewardType === "both") {
    if (task.moneyEur > 0) parts.push(`+${task.moneyEur.toFixed(2)} €`);
  }
  return parts.length > 0 ? parts.join(" · ") : "Pflicht ohne Bonus";
}

export function cadenceLabel(cadence: Cadence, recurrence?: TaskRecurrence): string {
  switch (cadence) {
    case "daily":
      return "Täglich";
    case "weekly":
      return "Wöchentlich";
    case "monthly":
      return "Monatlich";
    case "once":
      return "Einmalig";
    case "custom": {
      if (!recurrence) return "Benutzerdefiniert";
      if (recurrence.unit === "weeks") {
        return recurrence.interval === 1
          ? "Wöchentlich"
          : recurrence.interval === 2
            ? "Alle 14 Tage"
            : `Alle ${recurrence.interval} Wochen`;
      }
      return recurrence.interval === 1
        ? "Täglich"
        : recurrence.interval === 14
          ? "Alle 14 Tage"
          : `Alle ${recurrence.interval} Tage`;
    }
  }
}

function normalizeTemplateArea(value: unknown): ChoreTemplate["area"] {
  if (typeof value === "string") {
    const match = CHORE_TEMPLATES.find((t) => t.area === value);
    if (match) return match.area;
  }
  return CHORE_TEMPLATES[0]?.area ?? "Zimmer";
}

function sanitizeStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== "string") continue;
    const trimmed = entry.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

function sanitizeNumberArray(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  const result: number[] = [];
  for (const entry of raw) {
    const num = Math.round(Number(entry));
    if (!Number.isFinite(num) || num < 1 || num > 365 || seen.has(num)) continue;
    seen.add(num);
    result.push(num);
  }
  return result.sort((a, b) => a - b);
}

function sanitizeDateKey(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
  return match ? match[1] : undefined;
}

function sanitizeDateKeyArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of raw) {
    const key = sanitizeDateKey(entry);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(key);
  }
  return result.slice(-60);
}

function sanitizeScheduleMode(value: unknown): StreakScheduleMode | undefined {
  if (value === "weekdays" || value === "daily") return value;
  return undefined;
}

function sanitizeTaskRecurrence(
  raw: unknown,
  fallbackDateKey?: string
): TaskRecurrence | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  const unit: TaskRecurrence["unit"] =
    obj.unit === "weeks" ? "weeks" : "days";
  const rawInterval = Math.round(Number(obj.interval));
  const interval = Number.isFinite(rawInterval)
    ? Math.min(365, Math.max(1, rawInterval))
    : 2;
  const anchorDate =
    sanitizeDateKey(obj.anchorDate ?? obj.anchor_date) ??
    fallbackDateKey ??
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Berlin",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());

  return { unit, interval, anchorDate };
}

function sanitizeMilestoneRewards(
  raw: unknown,
  fallbackType: "screen_time_min" | "money_eur"
): StreakMilestoneRewardRecord | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const entries = Object.entries(raw as Record<string, unknown>);
  const result: StreakMilestoneRewardRecord = {};

  for (const [key, value] of entries) {
    const days = Math.round(Number(key));
    if (!Number.isFinite(days) || days < 1 || days > 365) continue;
    if (!value || typeof value !== "object") continue;

    const obj = value as Record<string, unknown>;
    const rewardType: "screen_time_min" | "money_eur" =
      obj.rewardType === "money_eur" ? "money_eur" : fallbackType;
    const rawAmount = Number(obj.rewardAmount);
    if (!Number.isFinite(rawAmount) || rawAmount <= 0) continue;

    result[days] = {
      rewardType,
      rewardAmount:
        rewardType === "money_eur"
          ? Number(rawAmount.toFixed(2))
          : Math.round(rawAmount),
    };
  }

  return Object.keys(result).length > 0 ? result : undefined;
}

function sanitizeStreakGoals(raw: unknown): StreakGoal[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((g): g is Record<string, unknown> => Boolean(g && typeof g === "object"))
    .map((g, idx): StreakGoalSanitized | null => {
      const title = typeof g.title === "string" ? g.title.trim() : "";
      if (!title) return null;

      const rewardType: "screen_time_min" | "money_eur" =
        g.rewardType === "money_eur" ? "money_eur" : "screen_time_min";
      const targetDays = Math.max(1, Math.round(Number(g.targetDays) || 7));
      const rawAmount = Number(g.rewardAmount);
      const rewardAmount =
        Number.isFinite(rawAmount) && rawAmount > 0
          ? rewardType === "money_eur"
            ? Number(rawAmount.toFixed(2))
            : Math.round(rawAmount)
          : rewardType === "money_eur"
            ? 1
            : 15;

      const milestones = sanitizeNumberArray(g.milestones);
      const claimedMilestones = sanitizeNumberArray(
        g.claimedMilestones ?? g.claimed_milestones
      );
      const milestoneRewards = sanitizeMilestoneRewards(
        g.milestoneRewards ?? g.milestone_rewards,
        rewardType
      );
      const scheduleMode = sanitizeScheduleMode(
        g.scheduleMode ?? g.schedule_mode
      );
      const paused = Boolean(g.paused);
      const pauseReasonRaw = g.pauseReason ?? g.pause_reason;
      const pauseReason =
        paused && typeof pauseReasonRaw === "string" && pauseReasonRaw.trim()
          ? pauseReasonRaw.trim()
          : undefined;
      const pausedAtRaw = g.pausedAt ?? g.paused_at;
      const pausedAt =
        paused && typeof pausedAtRaw === "string" && pausedAtRaw.trim()
          ? pausedAtRaw.trim()
          : undefined;
      const pausedUntil = paused
        ? sanitizeDateKey(g.pausedUntil ?? g.paused_until)
        : undefined;

      return {
        id: typeof g.id === "string" && g.id.trim() ? g.id : `sg-${idx}`,
        title,
        targetDays,
        taskId:
          typeof (g.taskId ?? g.task_id) === "string" &&
          String(g.taskId ?? g.task_id).trim()
            ? String(g.taskId ?? g.task_id).trim()
            : undefined,
        rewardType,
        rewardAmount,
        active: g.active !== false,
        claimedAt:
          typeof (g.claimedAt ?? g.claimed_at) === "string"
            ? String(g.claimedAt ?? g.claimed_at)
            : undefined,
        ...(milestones.length > 0 ? { milestones } : {}),
        ...(claimedMilestones.length > 0 ? { claimedMilestones } : {}),
        ...(milestoneRewards ? { milestoneRewards } : {}),
        ...(scheduleMode ? { scheduleMode } : {}),
        paused,
        ...(pauseReason ? { pauseReason } : {}),
        ...(pausedAt ? { pausedAt } : {}),
        ...(pausedUntil ? { pausedUntil } : {}),
      };
    })
    .filter((g): g is StreakGoalSanitized => g !== null);
}

function sanitizeTasks(raw: unknown): ChoreTask[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === "object"))
    .map((t) => {
      const candidate = t as unknown as TaskWithSkipMeta & Record<string, unknown>;
      const cadence: Cadence =
        candidate.cadence === "once" ||
        candidate.cadence === "daily" ||
        candidate.cadence === "weekly" ||
        candidate.cadence === "monthly" ||
        candidate.cadence === "custom"
          ? candidate.cadence
          : "weekly";
      const dueDate = sanitizeDateKey(candidate.dueDate ?? candidate.due_date);
      const recurrence =
        cadence === "custom"
          ? sanitizeTaskRecurrence(candidate.recurrence, dueDate)
          : undefined;
      const skippedDate = sanitizeDateKey(
        candidate.skippedDate ?? candidate.skipped_date
      );
      const skippedDates = sanitizeDateKeyArray(
        candidate.skippedDates ?? candidate.skipped_dates
      );
      if (skippedDate && !skippedDates.includes(skippedDate)) {
        skippedDates.push(skippedDate);
      }

      return {
        ...(candidate as ChoreTask),
        cadence,
        ...(dueDate ? { dueDate } : {}),
        ...(recurrence ? { recurrence } : {}),
        ...(skippedDate ? { skippedDate } : {}),
        ...(skippedDates.length > 0 ? { skippedDates } : {}),
      } as TaskWithSkipMeta;
    });
}

function sanitizeCustomTemplates(
  raw: unknown,
  deletedIds?: Set<string>
): ChoreTemplate[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === "object"))
    .map((t, idx): ChoreTemplate => {
      const rewardType: ChoreTemplate["rewardType"] =
        t.rewardType === "money_eur" || t.rewardType === "both"
          ? t.rewardType
          : "screen_time_min";
      const cadence: ChoreTemplate["cadence"] =
        t.cadence === "once" ||
        t.cadence === "daily" ||
        t.cadence === "monthly" ||
        t.cadence === "custom"
          ? t.cadence
          : "weekly";
      const min = Number(t.screenTimeMin);
      const eur = Number(t.moneyEur);
      const recurrence =
        cadence === "custom" ? sanitizeTaskRecurrence(t.recurrence) : undefined;

      return {
        id: typeof t.id === "string" && t.id.trim() ? t.id : `tpl-custom-${idx}`,
        title: typeof t.title === "string" ? t.title.trim() : "",
        description: typeof t.description === "string" ? t.description.trim() : "",
        area: normalizeTemplateArea(t.area),
        cadence,
        ...(recurrence ? { recurrence } : {}),
        assigneeId:
          typeof t.assigneeId === "string" && t.assigneeId.trim()
            ? t.assigneeId
            : "any",
        rewardType,
        screenTimeMin: Number.isFinite(min) ? Math.max(0, Math.round(min)) : 0,
        moneyEur: Number.isFinite(eur) ? Math.max(0, Number(eur.toFixed(2))) : 0,
      } as ChoreTemplate;
    })
    .filter((t) => t.title.length > 0 && !(deletedIds && deletedIds.has(t.id)));
}

export function sanitizeCustomRewardCatalog(raw: unknown): RewardCatalogItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item, idx): RewardCatalogItem => {
      const type: RewardCatalogItem["type"] =
        item.type === "money_eur" ? "money_eur" : "screen_time_min";
      const rawAmount = Number(item.amount);
      const amount = Number.isFinite(rawAmount)
        ? type === "money_eur"
          ? Math.max(0.5, Number(rawAmount.toFixed(2)))
          : Math.max(1, Math.round(rawAmount))
        : type === "money_eur"
          ? 5
          : 30;
      const label =
        typeof item.label === "string" && item.label.trim()
          ? item.label.trim()
          : typeof item.title === "string"
            ? item.title.trim()
            : "";
      const description =
        typeof item.description === "string" ? item.description.trim() : "";

      return {
        id: typeof item.id === "string" && item.id.trim() ? item.id : `rw-custom-${idx}`,
        label,
        description,
        type,
        amount,
      };
    })
    .filter((item) => item.label.length > 0);
}

function sanitizeImageUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("data:image/")
  ) {
    return trimmed;
  }
  return undefined;
}

export function sanitizeWishGoal(raw: unknown, fallbackId = "goal-default"): WishGoal | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const title = typeof obj.title === "string" ? obj.title.trim() : "";
  const targetAmount = Number(obj.targetAmount ?? obj.target_amount);
  if (!title || !Number.isFinite(targetAmount) || targetAmount <= 0) return null;

  const type: WishGoal["type"] =
    obj.type === "screen_time_min" ? "screen_time_min" : "money_eur";
  const imageUrl = sanitizeImageUrl(obj.imageUrl ?? obj.image_url);

  return {
    id: typeof obj.id === "string" && obj.id.trim() ? obj.id : fallbackId,
    title,
    description: typeof obj.description === "string" ? obj.description.trim() : "",
    ...(imageUrl ? { imageUrl } : {}),
    type,
    targetAmount:
      type === "money_eur"
        ? Number(targetAmount.toFixed(2))
        : Math.max(1, Math.round(targetAmount)),
    active: obj.active !== false,
    updatedAt:
      typeof (obj.updatedAt ?? obj.updated_at) === "string"
        ? String(obj.updatedAt ?? obj.updated_at)
        : new Date().toISOString(),
  };
}

export function sanitizeWishGoals(
  rawList: unknown,
  legacySingle?: unknown
): WishGoal[] {
  const list: WishGoal[] = [];
  if (Array.isArray(rawList)) {
    rawList.forEach((item, idx) => {
      const parsed = sanitizeWishGoal(item, `goal-${idx}`);
      if (parsed) list.push(parsed);
    });
  }
  if (list.length === 0 && legacySingle) {
    const legacy = sanitizeWishGoal(legacySingle, "goal-default");
    if (legacy) list.push({ ...legacy, active: true });
  }
  if (list.length > 0 && !list.some((g) => g.active)) {
    list[0] = { ...list[0], active: true };
  }
  return list;
}

export function sanitizeHouseholdState(raw: unknown): HouseholdState | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as Partial<HouseholdState> & Record<string, unknown>;
  if (!Array.isArray(candidate.members) || !Array.isArray(candidate.tasks)) {
    return null;
  }

  const tasks = sanitizeTasks(candidate.tasks);
  const wishGoals = sanitizeWishGoals(candidate.wishGoals, candidate.wishGoal);
  const streakGoals = sanitizeStreakGoals(
    candidate.streakGoals ?? candidate.streak_goals
  );
  const deletedTemplateIds = sanitizeStringArray(
    candidate.deletedTemplateIds ?? candidate.deleted_template_ids
  );
  const deletedSet = new Set(deletedTemplateIds);
  const hiddenTemplateIds = sanitizeStringArray(
    candidate.hiddenTemplateIds ?? candidate.hidden_template_ids
  ).filter((id) => !deletedSet.has(id));

  const streakPaused = Boolean(
    candidate.streakPaused ?? candidate.streak_paused
  );
  const streakPauseReasonRaw =
    candidate.streakPauseReason ?? candidate.streak_pause_reason;
  const streakPauseReason =
    streakPaused &&
    typeof streakPauseReasonRaw === "string" &&
    streakPauseReasonRaw.trim()
      ? streakPauseReasonRaw.trim()
      : undefined;
  const streakPausedAtRaw =
    candidate.streakPausedAt ?? candidate.streak_paused_at;
  const streakPausedAt =
    streakPaused &&
    typeof streakPausedAtRaw === "string" &&
    streakPausedAtRaw.trim()
      ? streakPausedAtRaw.trim()
      : undefined;
  const streakPausedUntil = streakPaused
    ? sanitizeDateKey(candidate.streakPausedUntil ?? candidate.streak_paused_until)
    : undefined;
  const streakScheduleMode = sanitizeScheduleMode(
    candidate.streakScheduleMode ?? candidate.streak_schedule_mode
  );

  return {
    members: candidate.members.map((m) =>
      m.id === "mia" && typeof m.name === "string" && m.name.startsWith("Mia")
        ? { ...m, name: "Mia" }
        : m
    ),
    tasks,
    redemptions: Array.isArray(candidate.redemptions) ? candidate.redemptions : [],
    activityLog: Array.isArray(candidate.activityLog) ? candidate.activityLog : [],
    customTemplates: sanitizeCustomTemplates(candidate.customTemplates, deletedSet),
    customRewardCatalog: sanitizeCustomRewardCatalog(candidate.customRewardCatalog),
    hiddenDefaultRewardIds: sanitizeStringArray(
      candidate.hiddenDefaultRewardIds ?? candidate.hidden_default_reward_ids
    ),
    hiddenTemplateIds,
    deletedTemplateIds,
    wishGoals,
    wishGoal: wishGoals.find((g) => g.active) ?? wishGoals[0] ?? null,
    streakGoals,
    streakPaused,
    ...(streakPauseReason ? { streakPauseReason } : {}),
    ...(streakPausedAt ? { streakPausedAt } : {}),
    ...(streakPausedUntil ? { streakPausedUntil } : {}),
    ...(streakScheduleMode ? { streakScheduleMode } : {}),
  } as HouseholdState;
}