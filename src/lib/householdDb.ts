import { SupabaseClient } from "@supabase/supabase-js";
import type { RewardCatalogItem } from "@/data/rewardCatalog";
import {
  sanitizeCustomRewardCatalog,
  sanitizeHouseholdState,
  sanitizeWishGoals,
} from "@/lib/householdFormat";
import {
  createEmptyHouseholdState,
  HouseholdPauseMeta,
  HouseholdStateWithPause,
  mapRowsToHouseholdState,
  MemberRow,
  normalizeActivityLog,
  normalizeCustomTemplates,
  normalizeRedemptionStatus,
  normalizeScheduleMode,
  normalizeStringArray,
  normalizeTaskRecurrence,
  RedemptionRow,
  TaskRow,
} from "@/lib/householdDbMappers";
import {
  fetchHouseholdMetaRow,
  HOUSEHOLD_STATE_ID,
  upsertHouseholdMetaRow,
} from "@/lib/householdDbMeta";
import {
  HouseholdState,
  StreakGoal,
  TaskRecurrence,
  TaskStreakConfig,
} from "@/types/household";

export const HOUSEHOLD_STORAGE_KEY = "familien_haushalt_v2";
export { HOUSEHOLD_STATE_ID };

export interface LinkedMemberSession {
  userId: string;
  memberId: string;
  role: "parent" | "child";
}

type TaskRowWithSkippedDates = TaskRow & {
  skipped_dates?: string[] | null;
  recurrence?: TaskRecurrence | null;
};

type TaskWithSkippedDates = HouseholdState["tasks"][number] & {
  skippedDates?: string[];
};

type StreakWithOptionalMeta = TaskStreakConfig & {
  last_approved_date?: string;
  pausedUntil?: string;
};

type StreakGoalWithPause = StreakGoal & {
  currentCount?: number;
  streakDays?: number;
  paused?: boolean;
  pauseReason?: string;
  pausedAt?: string;
  pausedUntil?: string;
  milestones?: number[];
  claimedMilestones?: number[];
  milestoneRewards?: Record<
    number,
    { rewardType: "screen_time_min" | "money_eur"; rewardAmount: number }
  >;
};

function normalizeDateKey(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
  return match ? match[1] : undefined;
}

function sanitizeStreakForRow(
  streak: unknown
): StreakWithOptionalMeta | undefined {
  if (!streak || typeof streak !== "object") return undefined;
  const s = streak as Record<string, unknown>;
  const count = Number(s.count);
  const targetDays = Number(s.targetDays);
  const lastApprovedDate = normalizeDateKey(
    s.lastApprovedDate ?? s.last_approved_date
  );
  const scheduleMode = normalizeScheduleMode(s.scheduleMode);

  return {
    enabled: Boolean(s.enabled),
    count: Number.isFinite(count) ? Math.max(0, Math.round(count)) : 0,
    targetDays: Number.isFinite(targetDays)
      ? Math.max(1, Math.round(targetDays))
      : 7,
    ...(lastApprovedDate ? { lastApprovedDate } : {}),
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

function mergeStreakWithRemote(
  localStreak: StreakWithOptionalMeta | undefined,
  remoteStreak: unknown
): StreakWithOptionalMeta | undefined {
  const local = sanitizeStreakForRow(localStreak);
  const remote = sanitizeStreakForRow(remoteStreak);

  if (!local) return remote;
  if (!remote) return local;

  const localDate = local.lastApprovedDate ?? "";
  const remoteDate = remote.lastApprovedDate ?? "";

  const base =
    remoteDate > localDate
      ? {
          ...local,
          enabled: remote.enabled || local.enabled,
          count: Math.max(remote.count, local.count),
          lastApprovedDate: remoteDate,
        }
      : localDate === remoteDate && localDate
        ? {
            ...local,
            enabled: local.enabled || remote.enabled,
            count: Math.max(local.count, remote.count),
            lastApprovedDate: localDate,
          }
        : local;

  return {
    ...base,
    scheduleMode: local.scheduleMode ?? remote.scheduleMode,
    paused: local.paused ?? remote.paused,
    pauseReason: local.paused ? local.pauseReason : remote.pauseReason,
    pausedAt: local.paused ? local.pausedAt : remote.pausedAt,
    pausedUntil: local.paused ? local.pausedUntil : remote.pausedUntil,
  };
}

function mergeStreakGoalPauseFields(
  sanitizedGoals: StreakGoal[],
  rawGoals: unknown
): StreakGoal[] {
  if (!Array.isArray(rawGoals) || rawGoals.length === 0) {
    return sanitizedGoals;
  }

  const rawById = new Map<string, StreakGoalWithPause>();
  for (const entry of rawGoals) {
    if (!entry || typeof entry !== "object") continue;
    const candidate = entry as StreakGoalWithPause;
    if (typeof candidate.id === "string" && candidate.id.trim()) {
      rawById.set(candidate.id, candidate);
    }
  }

  return sanitizedGoals.map((goal) => {
    const raw = rawById.get(goal.id);
    if (!raw) return goal;
    const g = goal as StreakGoalWithPause;

    return {
      ...goal,
      currentCount: g.currentCount ?? raw.currentCount,
      streakDays: g.streakDays ?? raw.streakDays,
      paused: g.paused ?? raw.paused,
      pauseReason: g.pauseReason ?? raw.pauseReason,
      pausedAt: g.pausedAt ?? raw.pausedAt,
      pausedUntil: g.pausedUntil ?? raw.pausedUntil,
      milestones: g.milestones ?? raw.milestones,
      claimedMilestones: g.claimedMilestones ?? raw.claimedMilestones,
      milestoneRewards: g.milestoneRewards ?? raw.milestoneRewards,
    } as StreakGoal;
  });
}

function mergeStreakGoalsWithRemote(
  localGoals: StreakGoal[],
  remoteGoals: StreakGoal[]
): StreakGoal[] {
  if (remoteGoals.length === 0) return localGoals;
  if (localGoals.length === 0) return remoteGoals;

  const remoteById = new Map(remoteGoals.map((g) => [g.id, g]));
  const merged = localGoals.map((local) => {
    const remote = remoteById.get(local.id) as StreakGoalWithPause | undefined;
    if (!remote) return local;
    const l = local as StreakGoalWithPause;

    const claimedMilestones = Array.from(
      new Set([
        ...(remote.claimedMilestones ?? []),
        ...(l.claimedMilestones ?? []),
      ])
    ).sort((a, b) => a - b);

    const claimedAt =
      l.claimedAt && remote.claimedAt
        ? l.claimedAt > remote.claimedAt
          ? l.claimedAt
          : remote.claimedAt
        : l.claimedAt ?? remote.claimedAt;

    return {
      ...remote,
      ...local,
      claimedAt,
      claimedMilestones,
      milestoneRewards: {
        ...(remote.milestoneRewards ?? {}),
        ...(l.milestoneRewards ?? {}),
      },
    } as StreakGoal;
  });

  for (const remote of remoteGoals) {
    if (!merged.some((g) => g.id === remote.id)) {
      merged.push(remote);
    }
  }
  return merged;
}

function buildSanitizedStreakGoals(
  memberRows: MemberRow[],
  rawStreakGoals: unknown
) {
  const sanitizedGoals =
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
      streakGoals: rawStreakGoals ?? [],
    })?.streakGoals ?? [];

  return mergeStreakGoalPauseFields(sanitizedGoals, rawStreakGoals);
}

export function loadLocalHouseholdState(): HouseholdState {
  if (typeof window === "undefined") {
    return createEmptyHouseholdState();
  }
  try {
    const raw = window.localStorage.getItem(HOUSEHOLD_STORAGE_KEY);
    if (!raw) {
      return createEmptyHouseholdState();
    }
    const parsed = JSON.parse(raw) as Partial<HouseholdStateWithPause> &
      Record<string, unknown>;
    const sanitized = sanitizeHouseholdState(
      parsed
    ) as HouseholdStateWithPause | null;
    if (!sanitized) {
      return createEmptyHouseholdState();
    }
    const deletedTemplateIds = normalizeStringArray(
      parsed.deletedTemplateIds ?? parsed.deleted_template_ids
    );
    const deletedSet = new Set(deletedTemplateIds);
    const streakGoals = mergeStreakGoalPauseFields(
      sanitized.streakGoals ?? [],
      parsed.streakGoals
    );

    return {
      ...sanitized,
      streakGoals,
      streakPaused: sanitized.streakPaused ?? Boolean(parsed.streakPaused),
      streakPauseReason: sanitized.streakPauseReason ?? parsed.streakPauseReason,
      streakPausedAt: sanitized.streakPausedAt ?? parsed.streakPausedAt,
      streakPausedUntil: sanitized.streakPausedUntil ?? parsed.streakPausedUntil,
      streakScheduleMode:
        sanitized.streakScheduleMode ??
        normalizeScheduleMode(parsed.streakScheduleMode),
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
    return createEmptyHouseholdState();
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
    const streakGoals = mergeStreakGoalPauseFields(
      sanitized?.streakGoals ?? [],
      state.streakGoals
    );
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
        streakPaused:
          sanitized?.streakPaused ?? Boolean(stateWithPause.streakPaused),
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

export async function fetchHouseholdStateFromSupabase(
  supabase: SupabaseClient,
  session?: LinkedMemberSession | null
): Promise<HouseholdState | null> {
  const resolvedSession =
    session !== undefined ? session : await fetchLinkedMemberSession(supabase);

  const [membersRes, tasksRes, redemptionsRes, metaRow] = await Promise.all([
    supabase
      .from("household_members")
      .select(
        "id, name, role, avatar, screen_time_balance_min, money_balance_eur, streak_days, sort_order"
      )
      .order("sort_order", { ascending: true }),
    supabase
      .from("chore_tasks")
      .select(
        "id, title, description, cadence, recurrence, due_date, assignee_id, reward_type, screen_time_min, money_eur, status, completed_by_id, approved_by_id, updated_at, sort_order, skipped_date, skipped_dates, streak"
      )
      .order("sort_order", { ascending: true }),
    supabase
      .from("redemptions")
      .select(
        "id, member_id, label, type, amount, status, rejection_reason, created_at"
      )
      .order("created_at", { ascending: false }),
    fetchHouseholdMetaRow(supabase),
  ]);

  if (membersRes.error) throw membersRes.error;
  if (tasksRes.error) throw tasksRes.error;
  if (redemptionsRes.error) throw redemptionsRes.error;

  const memberRows = (membersRes.data ?? []) as MemberRow[];
  const taskRows = (tasksRes.data ?? []) as TaskRowWithSkippedDates[];
  const redemptionRows = (redemptionsRes.data ?? []) as RedemptionRow[];

  if (
    memberRows.length === 0 &&
    taskRows.length === 0 &&
    redemptionRows.length === 0
  ) {
    return null;
  }

  const localFallback = loadLocalHouseholdState() as HouseholdStateWithPause;
  const activityLog = normalizeActivityLog(metaRow?.activity_log);

  const deletedTemplateIds =
    metaRow && Array.isArray(metaRow.deleted_template_ids)
      ? normalizeStringArray(metaRow.deleted_template_ids)
      : localFallback.deletedTemplateIds ?? [];
  const deletedSet = new Set(deletedTemplateIds);

  const customTemplates = normalizeCustomTemplates(
    metaRow?.custom_templates,
    deletedSet
  );

  const customRewardCatalog: RewardCatalogItem[] =
    metaRow && Array.isArray(metaRow.custom_reward_catalog)
      ? sanitizeCustomRewardCatalog(metaRow.custom_reward_catalog)
      : localFallback.customRewardCatalog ?? [];

  const hiddenDefaultRewardIds =
    metaRow && Array.isArray(metaRow.hidden_default_reward_ids)
      ? normalizeStringArray(metaRow.hidden_default_reward_ids)
      : localFallback.hiddenDefaultRewardIds ?? [];

  const hiddenTemplateIds = (
    metaRow && Array.isArray(metaRow.hidden_template_ids)
      ? normalizeStringArray(metaRow.hidden_template_ids)
      : localFallback.hiddenTemplateIds ?? []
  ).filter((id) => !deletedSet.has(id));

  const remoteGoals = sanitizeWishGoals(metaRow?.wish_goals, metaRow?.wish_goal);
  const localGoals = localFallback.wishGoals ?? [];
  const wishGoals =
    metaRow && Array.isArray(metaRow.wish_goals)
      ? remoteGoals
      : localGoals.length > remoteGoals.length
        ? localGoals
        : remoteGoals;

  const remoteStreakGoals = buildSanitizedStreakGoals(
    memberRows,
    metaRow?.streak_goals ?? []
  );
  const localStreakGoals = localFallback.streakGoals ?? [];
  const streakGoals =
    metaRow && Array.isArray(metaRow.streak_goals)
      ? mergeStreakGoalsWithRemote(localStreakGoals, remoteStreakGoals)
      : localStreakGoals.length > remoteStreakGoals.length
        ? localStreakGoals
        : remoteStreakGoals;

  const hasPauseCols =
    metaRow !== null &&
    (metaRow.streak_paused !== undefined ||
      metaRow.streak_paused_until !== undefined ||
      metaRow.streak_pause_reason !== undefined);

  const pauseMeta: HouseholdPauseMeta = hasPauseCols
    ? {
        streakPaused: Boolean(metaRow?.streak_paused),
        streakPauseReason:
          metaRow?.streak_pause_reason ?? localFallback.streakPauseReason,
        streakPausedAt:
          metaRow?.streak_paused_at ?? localFallback.streakPausedAt,
        streakPausedUntil:
          metaRow?.streak_paused_until ?? localFallback.streakPausedUntil,
        streakScheduleMode:
          normalizeScheduleMode(metaRow?.streak_schedule_mode) ??
          localFallback.streakScheduleMode,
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

  const mappedState = mapRowsToHouseholdState({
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
  });

  const skippedDatesById = new Map<string, string[]>();
  const recurrenceById = new Map<string, TaskRecurrence>();
  for (const row of taskRows) {
    const list = normalizeStringArray(row.skipped_dates);
    if (row.skipped_date && !list.includes(row.skipped_date)) {
      list.push(row.skipped_date);
    }
    if (list.length > 0) {
      skippedDatesById.set(row.id, list);
    }
    if (row.cadence === "custom") {
      const normalized = normalizeTaskRecurrence(
        row.recurrence,
        row.due_date ?? undefined
      );
      if (normalized) {
        recurrenceById.set(row.id, normalized);
      }
    }
  }

  const hydratedTasks = mappedState.tasks.map((task) => {
    const skippedDates = skippedDatesById.get(task.id);
    const recurrence = recurrenceById.get(task.id);
    return {
      ...task,
      ...(skippedDates ? { skippedDates } : {}),
      ...(recurrence ? { recurrence } : {}),
    } as HouseholdState["tasks"][number];
  });

  const hydratedState: HouseholdState = {
    ...mappedState,
    tasks: hydratedTasks,
  };

  if (resolvedSession?.role === "child") {
    return {
      ...hydratedState,
      members: hydratedState.members.filter(
        (m) => m.id === resolvedSession.memberId
      ),
      redemptions: hydratedState.redemptions.filter(
        (r) => r.memberId === resolvedSession.memberId
      ),
      activityLog: [],
    };
  }

  return hydratedState;
}

async function syncTableRows<TRow extends { id: string }>(
  supabase: SupabaseClient,
  table: "chore_tasks" | "redemptions",
  rows: TRow[],
  deleteStale: boolean
): Promise<void> {
  if (rows.length > 0) {
    const { error: upsertError } = await supabase
      .from(table)
      .upsert(rows, { onConflict: "id" });
    if (upsertError) throw upsertError;
  }

  if (deleteStale) {
    const { data: existingRows, error: existingError } = await supabase
      .from(table)
      .select("id");
    if (existingError) throw existingError;

    const nextIds = new Set(rows.map((r) => r.id));
    const staleIds = (existingRows ?? [])
      .map((row) => row.id as string)
      .filter((id) => !nextIds.has(id));

    if (staleIds.length > 0) {
      const { error: deleteError } = await supabase
        .from(table)
        .delete()
        .in("id", staleIds);
      if (deleteError) throw deleteError;
    }
  }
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

  const { data: existingTaskStreaks } =
    scopedTasks.length > 0
      ? await supabase
          .from("chore_tasks")
          .select("id, streak")
          .in(
            "id",
            scopedTasks.map((t) => t.id)
          )
      : { data: [] as Array<{ id: string; streak?: unknown }> };

  const remoteStreakById = new Map<string, unknown>();
  for (const row of existingTaskStreaks ?? []) {
    remoteStreakById.set(row.id as string, row.streak);
  }

  const taskRows: TaskRowWithSkippedDates[] = scopedTasks.map((t, index) => {
    const taskWithSkipped = t as TaskWithSkippedDates;
    const skippedDates = normalizeStringArray(taskWithSkipped.skippedDates);
    if (t.skippedDate && !skippedDates.includes(t.skippedDate)) {
      skippedDates.push(t.skippedDate);
    }

    const mergedStreak =
      t.streak !== undefined
        ? mergeStreakWithRemote(t.streak, remoteStreakById.get(t.id))
        : undefined;

    return {
      id: t.id,
      title: t.title,
      description: t.description,
      cadence: t.cadence,
      recurrence:
        t.cadence === "custom"
          ? (normalizeTaskRecurrence(t.recurrence, t.dueDate) ?? null)
          : null,
      due_date: t.dueDate ?? null,
      assignee_id: t.assigneeId,
      reward_type: t.rewardType,
      screen_time_min: t.screenTimeMin,
      money_eur: t.moneyEur,
      status: t.status,
      completed_by_id: t.completedById ?? null,
      approved_by_id: t.approvedById ?? null,
      updated_at: t.updatedAt,
      sort_order: index,
      skipped_date: t.skippedDate ?? null,
      skipped_dates: skippedDates,
      ...(mergedStreak !== undefined ? { streak: mergedStreak } : {}),
    };
  });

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

  await syncTableRows(supabase, "chore_tasks", taskRows, !isChildSession);
  await syncTableRows(supabase, "redemptions", redemptionRows, !isChildSession);

  if (isChildSession) {
    // Kind-Sessions dürfen die globale household_state-Meta-Zeile nicht überschreiben;
    // Claim-Stände bleiben bis zum Eltern-Sync lokal erhalten und werden beim Laden gemerged.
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
  const streakGoals = mergeStreakGoalPauseFields(
    sanitized?.streakGoals ?? [],
    state.streakGoals
  );

  await upsertHouseholdMetaRow(supabase, {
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
      normalizeScheduleMode(
        sanitized?.streakScheduleMode ?? stateWithPause.streakScheduleMode
      ) ?? "daily",
  });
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