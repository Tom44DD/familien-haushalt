import { SupabaseClient } from "@supabase/supabase-js";
import { CHORE_TEMPLATES, type ChoreTemplate } from "@/data/choreTemplates";
import type { RewardCatalogItem } from "@/data/rewardCatalog";
import { INITIAL_HOUSEHOLD_STATE } from "@/data/seed";
import {
  sanitizeCustomRewardCatalog,
  sanitizeHouseholdState,
  sanitizeWishGoals,
} from "@/lib/householdFormat";
import {
  ActivityLogEntry,
  Cadence,
  FamilyMember,
  HouseholdState,
  RedemptionStatus,
  RewardRedemption,
  RewardType,
  StreakGoal,
  StreakScheduleMode,
  TaskStatus,
  WishGoal,
} from "@/types/household";

export const HOUSEHOLD_STORAGE_KEY = "familien_haushalt_v2";
export const HOUSEHOLD_STATE_ID = "default";

export interface LinkedMemberSession {
  userId: string;
  memberId: string;
  role: "parent" | "child";
}

type MemberRow = {
  id: string;
  name: string;
  role: "parent" | "child";
  avatar: string;
  screen_time_balance_min: number;
  money_balance_eur: number | string;
  streak_days: number;
  sort_order: number;
};

type TaskRow = {
  id: string;
  title: string;
  description: string;
  cadence: Cadence;
  assignee_id: string;
  reward_type: RewardType;
  screen_time_min: number;
  money_eur: number | string;
  status: TaskStatus;
  completed_by_id: string | null;
  approved_by_id: string | null;
  updated_at: string;
  sort_order: number;
};

type RedemptionRow = {
  id: string;
  member_id: string;
  label: string;
  type: "screen_time_min" | "money_eur";
  amount: number | string;
  status: RedemptionStatus;
  rejection_reason?: string | null;
  created_at: string;
};

type HouseholdMetaRow = {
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

type HouseholdStateWithPause = HouseholdState & {
  streakPaused?: boolean;
  streakPauseReason?: string;
  streakPausedAt?: string;
  streakPausedUntil?: string;
  streakScheduleMode?: StreakScheduleMode;
};

function normalizeRedemptionStatus(value: unknown): RedemptionStatus {
  if (value === "fulfilled" || value === "rejected") return value;
  return "requested";
}

function normalizeStringArray(value: unknown): string[] {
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

function normalizeScheduleMode(value: unknown): StreakScheduleMode | undefined {
  if (value === "weekdays" || value === "daily") return value;
  return undefined;
}

function normalizeActivityLog(value: unknown): ActivityLogEntry[] {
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

function normalizeCustomTemplates(
  value: unknown,
  deletedIds?: Set<string>
): ChoreTemplate[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (tpl): tpl is Record<string, unknown> =>
        Boolean(tpl && typeof tpl === "object")
    )
    .map((tpl, idx): ChoreTemplate => {
      const rewardType: RewardType =
        tpl.rewardType === "money_eur" || tpl.rewardType === "both"
          ? tpl.rewardType
          : "screen_time_min";
      const cadence: Cadence =
        tpl.cadence === "once" ||
        tpl.cadence === "daily" ||
        tpl.cadence === "monthly"
          ? tpl.cadence
          : "weekly";
      const rawMin = Number(tpl.screenTimeMin);
      const rawEur = Number(tpl.moneyEur);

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

function createEmptyState(): HouseholdState {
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

export function loadLocalHouseholdState(): HouseholdState {
  if (typeof window === "undefined") {
    return createEmptyState();
  }
  try {
    const raw = window.localStorage.getItem(HOUSEHOLD_STORAGE_KEY);
    if (!raw) {
      return createEmptyState();
    }
    const parsed = JSON.parse(raw) as Partial<HouseholdStateWithPause> &
      Record<string, unknown>;
    const sanitized = sanitizeHouseholdState(parsed) as HouseholdStateWithPause | null;
    if (!sanitized) {
      return createEmptyState();
    }
    const deletedTemplateIds = normalizeStringArray(
      parsed.deletedTemplateIds ?? parsed.deleted_template_ids
    );
    const deletedSet = new Set(deletedTemplateIds);
    return {
      ...sanitized,
      redemptions: Array.isArray(parsed.redemptions)
        ? parsed.redemptions.map((r) => ({
            ...r,
            status: normalizeRedemptionStatus(r.status),
            rejectionReason: r.rejectionReason ?? undefined,
          }))
        : [],
      activityLog: normalizeActivityLog(parsed.activityLog),
      customTemplates: normalizeCustomTemplates(parsed.customTemplates, deletedSet),
      hiddenTemplateIds: normalizeStringArray(
        parsed.hiddenTemplateIds ?? parsed.hidden_template_ids
      ).filter((id) => !deletedSet.has(id)),
      deletedTemplateIds,
    } as HouseholdState;
  } catch {
    return createEmptyState();
  }
}

export function saveLocalHouseholdState(state: HouseholdState): void {
  if (typeof window === "undefined") return;
  try {
    const stateWithPause = state as HouseholdStateWithPause;
    const wishGoals = sanitizeWishGoals(state.wishGoals, state.wishGoal);
    const sanitized = sanitizeHouseholdState({
      ...state,
      streakGoals: state.streakGoals ?? [],
    }) as HouseholdStateWithPause | null;
    const streakGoals = sanitized?.streakGoals ?? [];
    const deletedTemplateIds = normalizeStringArray(state.deletedTemplateIds);
    const deletedSet = new Set(deletedTemplateIds);
    const hiddenTemplateIds = normalizeStringArray(state.hiddenTemplateIds).filter(
      (id) => !deletedSet.has(id)
    );

    window.localStorage.setItem(
      HOUSEHOLD_STORAGE_KEY,
      JSON.stringify({
        ...state,
        activityLog: normalizeActivityLog(state.activityLog),
        customTemplates: normalizeCustomTemplates(state.customTemplates, deletedSet),
        customRewardCatalog: sanitizeCustomRewardCatalog(state.customRewardCatalog),
        hiddenDefaultRewardIds: normalizeStringArray(state.hiddenDefaultRewardIds),
        hiddenTemplateIds,
        deletedTemplateIds,
        wishGoals,
        wishGoal: wishGoals.find((g) => g.active) ?? wishGoals[0] ?? null,
        streakGoals,
        streakPaused: sanitized?.streakPaused ?? Boolean(stateWithPause.streakPaused),
        streakPauseReason:
          sanitized?.streakPauseReason ?? stateWithPause.streakPauseReason,
        streakPausedAt: sanitized?.streakPausedAt ?? stateWithPause.streakPausedAt,
        streakPausedUntil:
          sanitized?.streakPausedUntil ?? stateWithPause.streakPausedUntil,
        streakScheduleMode:
          sanitized?.streakScheduleMode ?? stateWithPause.streakScheduleMode,
      })
    );
  } catch {
    // Ignorieren, z. B. bei Quota- oder Privacy-Mode-Einschränkungen
  }
}

export async function fetchLinkedMemberSession(
  supabase: SupabaseClient
): Promise<LinkedMemberSession | null> {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) return null;

  const { data: link, error: linkError } = await supabase
    .from("household_user_links")
    .select("member_id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (linkError || !link?.member_id) return null;

  const { data: member, error: memberError } = await supabase
    .from("household_members")
    .select("id, role")
    .eq("id", link.member_id)
    .maybeSingle();

  if (memberError || !member) return null;

  return {
    userId: user.id,
    memberId: member.id as string,
    role: member.role === "parent" ? "parent" : "child",
  };
}

function mapRowsToState(
  memberRows: MemberRow[],
  taskRows: TaskRow[],
  redemptionRows: RedemptionRow[],
  activityLog: ActivityLogEntry[],
  customTemplates: ChoreTemplate[],
  customRewardCatalog: RewardCatalogItem[],
  hiddenDefaultRewardIds: string[],
  hiddenTemplateIds: string[],
  deletedTemplateIds: string[],
  wishGoals: WishGoal[],
  streakGoals: StreakGoal[],
  pauseMeta?: {
    streakPaused?: boolean;
    streakPauseReason?: string;
    streakPausedAt?: string;
    streakPausedUntil?: string;
    streakScheduleMode?: StreakScheduleMode;
  }
): HouseholdState {
  const members: FamilyMember[] = memberRows.map((m) => ({
    id: m.id,
    name: m.name,
    role: m.role,
    avatar: m.avatar,
    screenTimeBalanceMin: Number(m.screen_time_balance_min) || 0,
    moneyBalanceEur: Number(m.money_balance_eur) || 0,
    streakDays: Number(m.streak_days) || 0,
  }));

  const tasks = taskRows.map((t) => ({
    id: t.id,
    title: t.title,
    description: t.description ?? "",
    cadence: t.cadence,
    assigneeId: t.assignee_id,
    rewardType: t.reward_type,
    screenTimeMin: Number(t.screen_time_min) || 0,
    moneyEur: Number(t.money_eur) || 0,
    status: t.status,
    completedById: t.completed_by_id ?? undefined,
    approvedById: t.approved_by_id ?? undefined,
    updatedAt: t.updated_at,
  }));

  const redemptions: RewardRedemption[] = redemptionRows.map((r) => ({
    id: r.id,
    memberId: r.member_id,
    label: r.label,
    type: r.type,
    amount: Number(r.amount) || 0,
    status: normalizeRedemptionStatus(r.status),
    rejectionReason: r.rejection_reason ?? undefined,
    createdAt: r.created_at,
  }));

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
    ...(pauseMeta?.streakPaused !== undefined
      ? { streakPaused: pauseMeta.streakPaused }
      : {}),
    ...(pauseMeta?.streakPauseReason
      ? { streakPauseReason: pauseMeta.streakPauseReason }
      : {}),
    ...(pauseMeta?.streakPausedAt
      ? { streakPausedAt: pauseMeta.streakPausedAt }
      : {}),
    ...(pauseMeta?.streakPausedUntil
      ? { streakPausedUntil: pauseMeta.streakPausedUntil }
      : {}),
    ...(pauseMeta?.streakScheduleMode
      ? { streakScheduleMode: pauseMeta.streakScheduleMode }
      : {}),
  } as HouseholdState;
}

export async function fetchHouseholdStateFromSupabase(
  supabase: SupabaseClient,
  session?: LinkedMemberSession | null
): Promise<HouseholdState | null> {
  const resolvedSession =
    session !== undefined ? session : await fetchLinkedMemberSession(supabase);

  const [membersRes, tasksRes, redemptionsRes, metaRes] = await Promise.all([
    supabase
      .from("household_members")
      .select(
        "id, name, role, avatar, screen_time_balance_min, money_balance_eur, streak_days, sort_order"
      )
      .order("sort_order", { ascending: true }),
    supabase
      .from("chore_tasks")
      .select(
        "id, title, description, cadence, assignee_id, reward_type, screen_time_min, money_eur, status, completed_by_id, approved_by_id, updated_at, sort_order"
      )
      .order("sort_order", { ascending: true }),
    supabase
      .from("redemptions")
      .select(
        "id, member_id, label, type, amount, status, rejection_reason, created_at"
      )
      .order("created_at", { ascending: false }),
    supabase
      .from("household_state")
      .select(
        "id, activity_log, custom_templates, custom_reward_catalog, hidden_default_reward_ids, hidden_template_ids, deleted_template_ids, wish_goals, wish_goal, streak_goals, streak_paused, streak_pause_reason, streak_paused_at, streak_paused_until, streak_schedule_mode"
      )
      .eq("id", HOUSEHOLD_STATE_ID)
      .maybeSingle(),
  ]);

  if (membersRes.error) throw membersRes.error;
  if (tasksRes.error) throw tasksRes.error;
  if (redemptionsRes.error) throw redemptionsRes.error;

  const memberRows = (membersRes.data ?? []) as MemberRow[];
  const taskRows = (tasksRes.data ?? []) as TaskRow[];
  const redemptionRows = (redemptionsRes.data ?? []) as RedemptionRow[];

  if (
    memberRows.length === 0 &&
    taskRows.length === 0 &&
    redemptionRows.length === 0
  ) {
    return null;
  }

  let metaRow = (metaRes.error ? null : metaRes.data) as HouseholdMetaRow | null;
  if (metaRes.error) {
    const withoutPauseMeta = await supabase
      .from("household_state")
      .select(
        "id, activity_log, custom_templates, custom_reward_catalog, hidden_default_reward_ids, hidden_template_ids, deleted_template_ids, wish_goals, wish_goal, streak_goals"
      )
      .eq("id", HOUSEHOLD_STATE_ID)
      .maybeSingle();
    if (!withoutPauseMeta.error) {
      metaRow = withoutPauseMeta.data as HouseholdMetaRow | null;
    } else {
      const withoutDeletedTplMeta = await supabase
        .from("household_state")
        .select(
          "id, activity_log, custom_templates, custom_reward_catalog, hidden_default_reward_ids, hidden_template_ids, wish_goals, wish_goal, streak_goals"
        )
        .eq("id", HOUSEHOLD_STATE_ID)
        .maybeSingle();
      if (!withoutDeletedTplMeta.error) {
        metaRow = withoutDeletedTplMeta.data as HouseholdMetaRow | null;
      } else {
        const withoutHiddenTplMeta = await supabase
          .from("household_state")
          .select(
            "id, activity_log, custom_templates, custom_reward_catalog, hidden_default_reward_ids, wish_goals, wish_goal, streak_goals"
          )
          .eq("id", HOUSEHOLD_STATE_ID)
          .maybeSingle();
        if (!withoutHiddenTplMeta.error) {
          metaRow = withoutHiddenTplMeta.data as HouseholdMetaRow | null;
        } else {
          const withoutStreakMeta = await supabase
            .from("household_state")
            .select(
              "id, activity_log, custom_templates, custom_reward_catalog, hidden_default_reward_ids, wish_goals, wish_goal"
            )
            .eq("id", HOUSEHOLD_STATE_ID)
            .maybeSingle();
          if (!withoutStreakMeta.error) {
            metaRow = withoutStreakMeta.data as HouseholdMetaRow | null;
          } else {
            const fallbackMeta = await supabase
              .from("household_state")
              .select(
                "id, activity_log, custom_templates, custom_reward_catalog, wish_goals, wish_goal"
              )
              .eq("id", HOUSEHOLD_STATE_ID)
              .maybeSingle();
            if (!fallbackMeta.error) {
              metaRow = fallbackMeta.data as HouseholdMetaRow | null;
            } else {
              const legacyMeta = await supabase
                .from("household_state")
                .select("id, activity_log, custom_templates, wish_goal")
                .eq("id", HOUSEHOLD_STATE_ID)
                .maybeSingle();
              if (!legacyMeta.error) {
                metaRow = legacyMeta.data as HouseholdMetaRow | null;
              }
            }
          }
        }
      }
    }
  }

  const localFallback = loadLocalHouseholdState() as HouseholdStateWithPause;
  const activityLog = normalizeActivityLog(metaRow?.activity_log);

  const hasDeletedTemplatesCol = Boolean(
    metaRow && Array.isArray(metaRow.deleted_template_ids)
  );
  const deletedTemplateIds = hasDeletedTemplatesCol
    ? normalizeStringArray(metaRow?.deleted_template_ids)
    : localFallback.deletedTemplateIds ?? [];
  const deletedSet = new Set(deletedTemplateIds);

  const customTemplates = normalizeCustomTemplates(
    metaRow?.custom_templates,
    deletedSet
  );

  const hasCustomCatalogCol = Boolean(
    metaRow && Array.isArray(metaRow.custom_reward_catalog)
  );
  const customRewardCatalog = hasCustomCatalogCol
    ? sanitizeCustomRewardCatalog(metaRow?.custom_reward_catalog)
    : localFallback.customRewardCatalog ?? [];

  const hasHiddenDefaultsCol = Boolean(
    metaRow && Array.isArray(metaRow.hidden_default_reward_ids)
  );
  const hiddenDefaultRewardIds = hasHiddenDefaultsCol
    ? normalizeStringArray(metaRow?.hidden_default_reward_ids)
    : localFallback.hiddenDefaultRewardIds ?? [];

  const hasHiddenTemplatesCol = Boolean(
    metaRow && Array.isArray(metaRow.hidden_template_ids)
  );
  const hiddenTemplateIds = (
    hasHiddenTemplatesCol
      ? normalizeStringArray(metaRow?.hidden_template_ids)
      : localFallback.hiddenTemplateIds ?? []
  ).filter((id) => !deletedSet.has(id));

  const hasWishGoalsColumn = Boolean(metaRow && Array.isArray(metaRow.wish_goals));
  const remoteGoals = sanitizeWishGoals(metaRow?.wish_goals, metaRow?.wish_goal);
  const localGoals = localFallback.wishGoals ?? [];
  const wishGoals = hasWishGoalsColumn
    ? remoteGoals
    : localGoals.length > remoteGoals.length
      ? localGoals
      : remoteGoals;

  const hasStreakGoalsColumn = Boolean(
    metaRow && Array.isArray(metaRow.streak_goals)
  );
  const remoteStreakGoals =
    sanitizeHouseholdState({
      members: memberRows.map((m) => ({
        id: m.id,
        name: m.name,
        role: m.role,
        avatar: m.avatar,
        screenTimeBalanceMin: Number(m.screen_time_balance_min) || 0,
        moneyBalanceEur: Number(m.money_balance_eur) || 0,
        streakDays: Number(m.streak_days) || 0,
      })),
      tasks: [],
      streakGoals: metaRow?.streak_goals ?? [],
    })?.streakGoals ?? [];
  const localStreakGoals = localFallback.streakGoals ?? [];
  const streakGoals = hasStreakGoalsColumn
    ? remoteStreakGoals
    : localStreakGoals.length > remoteStreakGoals.length
      ? localStreakGoals
      : remoteStreakGoals;

  const hasPauseCols =
    metaRow !== null &&
    (metaRow.streak_paused !== undefined ||
      metaRow.streak_paused_until !== undefined ||
      metaRow.streak_pause_reason !== undefined);

  const pauseMeta = hasPauseCols
    ? {
        streakPaused: Boolean(metaRow?.streak_paused),
        streakPauseReason: metaRow?.streak_pause_reason ?? undefined,
        streakPausedAt: metaRow?.streak_paused_at ?? undefined,
        streakPausedUntil: metaRow?.streak_paused_until ?? undefined,
        streakScheduleMode: normalizeScheduleMode(metaRow?.streak_schedule_mode),
      }
    : {
        streakPaused: localFallback.streakPaused,
        streakPauseReason: localFallback.streakPauseReason,
        streakPausedAt: localFallback.streakPausedAt,
        streakPausedUntil: localFallback.streakPausedUntil,
        streakScheduleMode:
          normalizeScheduleMode(metaRow?.streak_schedule_mode) ??
          localFallback.streakScheduleMode,
      };

  const mappedState = mapRowsToState(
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
    pauseMeta
  );

  if (resolvedSession?.role === "child") {
    return {
      ...mappedState,
      members: mappedState.members.filter(
        (m) => m.id === resolvedSession.memberId
      ),
      redemptions: mappedState.redemptions.filter(
        (r) => r.memberId === resolvedSession.memberId
      ),
      activityLog: [],
    };
  }

  return mappedState;
}

export async function saveHouseholdStateToSupabase(
  supabase: SupabaseClient,
  state: HouseholdState,
  session?: LinkedMemberSession | null
): Promise<void> {
  const resolvedSession =
    session !== undefined ? session : await fetchLinkedMemberSession(supabase);
  const isChildSession = resolvedSession?.role === "child";

  const scopedMembers = isChildSession
    ? state.members.filter((m) => m.id === resolvedSession.memberId)
    : state.members;

  const memberRows: MemberRow[] = scopedMembers.map((m, index) => ({
    id: m.id,
    name: m.name,
    role: m.role,
    avatar: m.avatar,
    screen_time_balance_min: m.screenTimeBalanceMin,
    money_balance_eur: m.moneyBalanceEur,
    streak_days: m.streakDays,
    sort_order: index,
  }));

  const scopedTasks = isChildSession
    ? state.tasks.filter(
        (t) =>
          t.assigneeId === resolvedSession.memberId || t.assigneeId === "any"
      )
    : state.tasks;

  const taskRows: TaskRow[] = scopedTasks.map((t, index) => ({
    id: t.id,
    title: t.title,
    description: t.description,
    cadence: t.cadence,
    assignee_id: t.assigneeId,
    reward_type: t.rewardType,
    screen_time_min: t.screenTimeMin,
    money_eur: t.moneyEur,
    status: t.status,
    completed_by_id: t.completedById ?? null,
    approved_by_id: t.approvedById ?? null,
    updated_at: t.updatedAt,
    sort_order: index,
  }));

  const scopedRedemptions = isChildSession
    ? state.redemptions.filter((r) => r.memberId === resolvedSession.memberId)
    : state.redemptions;

  const redemptionRows: RedemptionRow[] = scopedRedemptions.map((r) => ({
    id: r.id,
    member_id: r.memberId,
    label: r.label,
    type: r.type,
    amount: r.amount,
    status: normalizeRedemptionStatus(r.status),
    rejection_reason: r.rejectionReason ?? null,
    created_at: r.createdAt,
  }));

  if (memberRows.length > 0) {
    const { error: membersError } = await supabase
      .from("household_members")
      .upsert(memberRows, { onConflict: "id" });
    if (membersError) throw membersError;
  }

  if (!isChildSession) {
    const { data: existingTasks, error: existingTasksError } = await supabase
      .from("chore_tasks")
      .select("id");
    if (existingTasksError) throw existingTasksError;

    const nextTaskIds = new Set(taskRows.map((t) => t.id));
    const staleTaskIds = (existingTasks ?? [])
      .map((row) => row.id as string)
      .filter((id) => !nextTaskIds.has(id));

    if (staleTaskIds.length > 0) {
      const { error: deleteTasksError } = await supabase
        .from("chore_tasks")
        .delete()
        .in("id", staleTaskIds);
      if (deleteTasksError) throw deleteTasksError;
    }
  }

  if (taskRows.length > 0) {
    const { error: tasksError } = await supabase
      .from("chore_tasks")
      .upsert(taskRows, { onConflict: "id" });
    if (tasksError) throw tasksError;
  }

  if (!isChildSession) {
    const { data: existingRedemptions, error: existingRedemptionsError } =
      await supabase.from("redemptions").select("id");
    if (existingRedemptionsError) throw existingRedemptionsError;

    const nextRedemptionIds = new Set(redemptionRows.map((r) => r.id));
    const staleRedemptionIds = (existingRedemptions ?? [])
      .map((row) => row.id as string)
      .filter((id) => !nextRedemptionIds.has(id));

    if (staleRedemptionIds.length > 0) {
      const { error: deleteRedemptionsError } = await supabase
        .from("redemptions")
        .delete()
        .in("id", staleRedemptionIds);
      if (deleteRedemptionsError) throw deleteRedemptionsError;
    }
  }

  if (redemptionRows.length > 0) {
    const { error: redemptionsError } = await supabase
      .from("redemptions")
      .upsert(redemptionRows, { onConflict: "id" });
    if (redemptionsError) throw redemptionsError;
  }

  if (isChildSession) {
    return;
  }

  const stateWithPause = state as HouseholdStateWithPause;
  const activityLog = normalizeActivityLog(state.activityLog);
  const deletedTemplateIds = normalizeStringArray(state.deletedTemplateIds);
  const deletedSet = new Set(deletedTemplateIds);
  const customTemplates = normalizeCustomTemplates(
    state.customTemplates,
    deletedSet
  );
  const customRewardCatalog = sanitizeCustomRewardCatalog(state.customRewardCatalog);
  const hiddenDefaultRewardIds = normalizeStringArray(state.hiddenDefaultRewardIds);
  const hiddenTemplateIds = normalizeStringArray(state.hiddenTemplateIds).filter(
    (id) => !deletedSet.has(id)
  );
  const wishGoals = sanitizeWishGoals(state.wishGoals, state.wishGoal);
  const activeWishGoal = wishGoals.find((g) => g.active) ?? wishGoals[0] ?? null;
  const sanitized = sanitizeHouseholdState({
    ...state,
    streakGoals: state.streakGoals ?? [],
  }) as HouseholdStateWithPause | null;
  const streakGoals = sanitized?.streakGoals ?? [];

  const pausePayload = {
    streak_paused: Boolean(
      sanitized?.streakPaused ?? stateWithPause.streakPaused
    ),
    streak_pause_reason:
      sanitized?.streakPauseReason ?? stateWithPause.streakPauseReason ?? null,
    streak_paused_at:
      sanitized?.streakPausedAt ?? stateWithPause.streakPausedAt ?? null,
    streak_paused_until:
      sanitized?.streakPausedUntil ?? stateWithPause.streakPausedUntil ?? null,
    streak_schedule_mode:
      sanitized?.streakScheduleMode ??
      stateWithPause.streakScheduleMode ??
      "daily",
  };

  const basePayload = {
    id: HOUSEHOLD_STATE_ID,
    activity_log: activityLog,
    custom_templates: customTemplates,
    custom_reward_catalog: customRewardCatalog,
    hidden_default_reward_ids: hiddenDefaultRewardIds,
    hidden_template_ids: hiddenTemplateIds,
    deleted_template_ids: deletedTemplateIds,
    wish_goals: wishGoals,
    wish_goal: activeWishGoal,
    streak_goals: streakGoals,
  };

  const { error: metaError } = await supabase
    .from("household_state")
    .upsert({ ...basePayload, ...pausePayload }, { onConflict: "id" });

  if (metaError) {
    const { error: withoutPauseError } = await supabase
      .from("household_state")
      .upsert(basePayload, { onConflict: "id" });
    if (withoutPauseError) {
      const { error: withoutDeletedTplError } = await supabase
        .from("household_state")
        .upsert(
          {
            id: HOUSEHOLD_STATE_ID,
            activity_log: activityLog,
            custom_templates: customTemplates,
            custom_reward_catalog: customRewardCatalog,
            hidden_default_reward_ids: hiddenDefaultRewardIds,
            hidden_template_ids: hiddenTemplateIds,
            wish_goals: wishGoals,
            wish_goal: activeWishGoal,
            streak_goals: streakGoals,
          },
          { onConflict: "id" }
        );
      if (withoutDeletedTplError) {
        const { error: withoutHiddenTplError } = await supabase
          .from("household_state")
          .upsert(
            {
              id: HOUSEHOLD_STATE_ID,
              activity_log: activityLog,
              custom_templates: customTemplates,
              custom_reward_catalog: customRewardCatalog,
              wish_goals: wishGoals,
              wish_goal: activeWishGoal,
              streak_goals: streakGoals,
            },
            { onConflict: "id" }
          );
        if (withoutHiddenTplError) {
          const { error: withoutStreakError } = await supabase
            .from("household_state")
            .upsert(
              {
                id: HOUSEHOLD_STATE_ID,
                activity_log: activityLog,
                custom_templates: customTemplates,
                custom_reward_catalog: customRewardCatalog,
                wish_goals: wishGoals,
                wish_goal: activeWishGoal,
              },
              { onConflict: "id" }
            );
          if (withoutStreakError) {
            const { error: fallbackError } = await supabase
              .from("household_state")
              .upsert(
                {
                  id: HOUSEHOLD_STATE_ID,
                  activity_log: activityLog,
                  custom_templates: customTemplates,
                  wish_goal: activeWishGoal,
                },
                { onConflict: "id" }
              );
            if (fallbackError) throw fallbackError;
          }
        }
      }
    }
  }
}

export async function fetchHouseholdFromSupabase(
  supabase: SupabaseClient,
  session?: LinkedMemberSession | null
): Promise<HouseholdState | null> {
  return fetchHouseholdStateFromSupabase(supabase, session);
}

export async function upsertHouseholdToSupabase(
  supabase: SupabaseClient,
  state: HouseholdState,
  session?: LinkedMemberSession | null
): Promise<void> {
  return saveHouseholdStateToSupabase(supabase, state, session);
}

export function subscribeHouseholdChanges(
  supabase: SupabaseClient,
  onChange: () => void
): () => void {
  const channel = supabase
    .channel("household-sync")
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "household_members" },
      onChange
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "chore_tasks" },
      onChange
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "redemptions" },
      onChange
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "household_state" },
      onChange
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}