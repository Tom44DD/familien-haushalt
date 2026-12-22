import { SupabaseClient } from "@supabase/supabase-js";
import type { ChoreTemplate } from "@/data/choreTemplates";
import type { RewardCatalogItem } from "@/data/rewardCatalog";
import type {
  ActivityLogEntry,
  StreakGoal,
  StreakScheduleMode,
  WishGoal,
} from "@/types/household";

export const HOUSEHOLD_STATE_ID = "default";

export type HouseholdMetaRow = {
  id: string;
  activity_log?: ActivityLogEntry[] | null;
  custom_templates?: ChoreTemplate[] | null;
  custom_reward_catalog?: RewardCatalogItem[] | null;
  hidden_default_reward_ids?: string[] | null;
  hidden_template_ids?: string[] | null;
  deleted_template_ids?: string[] | null;
  wish_goals?: WishGoal[] | null;
  wish_goal?: WishGoal | null;
  streak_goals?: StreakGoal[] | null;
  streak_paused?: boolean | null;
  streak_pause_reason?: string | null;
  streak_paused_at?: string | null;
  streak_paused_until?: string | null;
  streak_schedule_mode?: StreakScheduleMode | null;
};

export type HouseholdMetaUpsertPayload = {
  id: string;
  activity_log: ActivityLogEntry[];
  custom_templates: ChoreTemplate[];
  custom_reward_catalog: RewardCatalogItem[];
  hidden_default_reward_ids: string[];
  hidden_template_ids: string[];
  deleted_template_ids: string[];
  wish_goals: WishGoal[];
  wish_goal: WishGoal | null;
  streak_goals: StreakGoal[];
  streak_paused: boolean;
  streak_pause_reason: string | null;
  streak_paused_at: string | null;
  streak_paused_until: string | null;
  streak_schedule_mode: StreakScheduleMode;
};

const META_SELECT_STEPS = [
  "id, activity_log, custom_templates, custom_reward_catalog, hidden_default_reward_ids, hidden_template_ids, deleted_template_ids, wish_goals, wish_goal, streak_goals, streak_paused, streak_pause_reason, streak_paused_at, streak_paused_until, streak_schedule_mode",
  "id, activity_log, custom_templates, custom_reward_catalog, hidden_default_reward_ids, hidden_template_ids, deleted_template_ids, wish_goals, wish_goal, streak_goals",
  "id, activity_log, custom_templates, custom_reward_catalog, hidden_default_reward_ids, hidden_template_ids, wish_goals, wish_goal, streak_goals",
  "id, activity_log, custom_templates, custom_reward_catalog, hidden_default_reward_ids, wish_goals, wish_goal, streak_goals",
  "id, activity_log, custom_templates, custom_reward_catalog, hidden_default_reward_ids, wish_goals, wish_goal",
  "id, activity_log, custom_templates, custom_reward_catalog, wish_goals, wish_goal",
  "id, activity_log, custom_templates, wish_goal",
] as const;

function isMissingColumnError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { code?: string; message?: string; details?: string };
  const text = `${err.code ?? ""} ${err.message ?? ""} ${err.details ?? ""}`.toLowerCase();
  return (
    err.code === "42703" ||
    err.code === "PGRST204" ||
    text.includes("column") ||
    text.includes("does not exist") ||
    text.includes("schema cache")
  );
}

export async function fetchHouseholdMetaRow(
  supabase: SupabaseClient
): Promise<HouseholdMetaRow | null> {
  let fallbackError: unknown = null;

  for (const columns of META_SELECT_STEPS) {
    const res = await supabase
      .from("household_state")
      .select(columns)
      .eq("id", HOUSEHOLD_STATE_ID)
      .maybeSingle();

    if (!res.error) {
      return (res.data as HouseholdMetaRow | null) ?? null;
    }

    fallbackError = res.error;
    if (!isMissingColumnError(res.error)) {
      throw res.error;
    }
  }

  if (fallbackError && !isMissingColumnError(fallbackError)) {
    throw fallbackError;
  }

  return null;
}

export async function upsertHouseholdMetaRow(
  supabase: SupabaseClient,
  payload: HouseholdMetaUpsertPayload
): Promise<void> {
  const {
    id,
    activity_log,
    custom_templates,
    custom_reward_catalog,
    hidden_default_reward_ids,
    hidden_template_ids,
    deleted_template_ids,
    wish_goals,
    wish_goal,
    streak_goals,
    streak_paused,
    streak_pause_reason,
    streak_paused_at,
    streak_paused_until,
    streak_schedule_mode,
  } = payload;

  const pausePayload = {
    streak_paused,
    streak_pause_reason,
    streak_paused_at,
    streak_paused_until,
    streak_schedule_mode,
  };

  const candidates: Record<string, unknown>[] = [
    payload,
    {
      id,
      activity_log,
      custom_templates,
      custom_reward_catalog,
      hidden_default_reward_ids,
      hidden_template_ids,
      deleted_template_ids,
      wish_goals,
      wish_goal,
      streak_goals,
      ...pausePayload,
    },
    {
      id,
      activity_log,
      custom_templates,
      custom_reward_catalog,
      hidden_default_reward_ids,
      hidden_template_ids,
      deleted_template_ids,
      wish_goals,
      wish_goal,
      streak_goals,
    },
    {
      id,
      activity_log,
      custom_templates,
      custom_reward_catalog,
      hidden_default_reward_ids,
      hidden_template_ids,
      wish_goals,
      wish_goal,
      streak_goals,
    },
    {
      id,
      activity_log,
      custom_templates,
      custom_reward_catalog,
      hidden_default_reward_ids,
      wish_goals,
      wish_goal,
      streak_goals,
    },
    {
      id,
      activity_log,
      custom_templates,
      custom_reward_catalog,
      hidden_default_reward_ids,
      wish_goals,
      wish_goal,
    },
    {
      id,
      activity_log,
      custom_templates,
      wish_goal,
    },
  ];

  let lastError: unknown = null;
  for (const candidate of candidates) {
    const { error } = await supabase
      .from("household_state")
      .upsert(candidate, { onConflict: "id" });
    if (!error) return;
    lastError = error;

    // Bei Auth-/RLS-/Netzwerkfehlern sofort abbrechen statt blind Spalten wegzulassen
    if (!isMissingColumnError(error)) {
      throw error;
    }
  }

  if (lastError) throw lastError;
}