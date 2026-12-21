import { INITIAL_HOUSEHOLD_STATE } from "@/data/seed";
import { getSupabaseClient } from "@/lib/supabase";
import {
  Cadence,
  ChoreTask,
  FamilyMember,
  HouseholdState,
  RewardRedemption,
  RewardType,
  Role,
  TaskStatus,
} from "@/types/household";

interface MemberRow {
  id: string;
  name: string;
  role: Role;
  avatar: string;
  screen_time_balance_min: number;
  money_balance_eur: number | string;
  streak_days: number;
}

interface TaskRow {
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
}

interface RedemptionRow {
  id: string;
  member_id: string;
  label: string;
  type: "screen_time_min" | "money_eur";
  amount: number;
  status: "requested" | "fulfilled";
  created_at: string;
}

function toMemberRow(m: FamilyMember): MemberRow {
  return {
    id: m.id,
    name: m.name,
    role: m.role,
    avatar: m.avatar,
    screen_time_balance_min: m.screenTimeBalanceMin,
    money_balance_eur: m.moneyBalanceEur,
    streak_days: m.streakDays,
  };
}

function fromMemberRow(r: MemberRow): FamilyMember {
  return {
    id: r.id,
    name: r.name,
    role: r.role,
    avatar: r.avatar,
    screenTimeBalanceMin: Number(r.screen_time_balance_min) || 0,
    moneyBalanceEur: Number(r.money_balance_eur) || 0,
    streakDays: Number(r.streak_days) || 0,
  };
}

function toTaskRow(t: ChoreTask): TaskRow {
  return {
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
  };
}

function fromTaskRow(r: TaskRow): ChoreTask {
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    cadence: r.cadence,
    assigneeId: r.assignee_id,
    rewardType: r.reward_type,
    screenTimeMin: Number(r.screen_time_min) || 0,
    moneyEur: Number(r.money_eur) || 0,
    status: r.status,
    completedById: r.completed_by_id ?? undefined,
    approvedById: r.approved_by_id ?? undefined,
    updatedAt: r.updated_at,
  };
}

function toRedemptionRow(r: RewardRedemption): RedemptionRow {
  return {
    id: r.id,
    member_id: r.memberId,
    label: r.label,
    type: r.type,
    amount: r.amount,
    status: r.status,
    created_at: r.createdAt,
  };
}

function fromRedemptionRow(r: RedemptionRow): RewardRedemption {
  return {
    id: r.id,
    memberId: r.member_id,
    label: r.label,
    type: r.type,
    amount: Number(r.amount) || 0,
    status: r.status,
    createdAt: r.created_at,
  };
}

export async function fetchHouseholdFromSupabase(): Promise<HouseholdState | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;

  const [membersRes, tasksRes, redemptionsRes] = await Promise.all([
    supabase.from("family_members").select("*").order("role", { ascending: false }),
    supabase.from("chore_tasks").select("*").order("updated_at", { ascending: false }),
    supabase.from("reward_redemptions").select("*").order("created_at", { ascending: false }),
  ]);

  if (membersRes.error || tasksRes.error || redemptionsRes.error) {
    throw new Error(
      membersRes.error?.message ||
        tasksRes.error?.message ||
        redemptionsRes.error?.message ||
        "Supabase-Ladefehler"
    );
  }

  const membersData = (membersRes.data ?? []) as MemberRow[];
  const tasksData = (tasksRes.data ?? []) as TaskRow[];
  const redemptionsData = (redemptionsRes.data ?? []) as RedemptionRow[];

  if (membersData.length === 0 && tasksData.length === 0) {
    await upsertHouseholdToSupabase(INITIAL_HOUSEHOLD_STATE);
    return INITIAL_HOUSEHOLD_STATE;
  }

  return {
    members: membersData.map(fromMemberRow),
    tasks: tasksData.map(fromTaskRow),
    redemptions: redemptionsData.map(fromRedemptionRow),
  };
}

export async function upsertHouseholdToSupabase(state: HouseholdState): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;

  const [mErr, tErr, rErr] = await Promise.all([
    supabase.from("family_members").upsert(state.members.map(toMemberRow)),
    supabase.from("chore_tasks").upsert(state.tasks.map(toTaskRow)),
    supabase.from("reward_redemptions").upsert(state.redemptions.map(toRedemptionRow)),
  ]);

  if (mErr.error || tErr.error || rErr.error) {
    throw new Error(
      mErr.error?.message || tErr.error?.message || rErr.error?.message || "Supabase-Schreibfehler"
    );
  }
}

export function subscribeHouseholdChanges(onChange: () => void): () => void {
  const supabase = getSupabaseClient();
  if (!supabase) return () => {};

  const channel = supabase
    .channel("household-realtime")
    .on("postgres_changes", { event: "*", schema: "public", table: "family_members" }, onChange)
    .on("postgres_changes", { event: "*", schema: "public", table: "chore_tasks" }, onChange)
    .on("postgres_changes", { event: "*", schema: "public", table: "reward_redemptions" }, onChange)
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}