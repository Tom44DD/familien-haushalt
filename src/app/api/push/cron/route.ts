import { NextResponse } from "next/server";
import { sendNotification, setVapidDetails } from "web-push";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function normalizeVapidSubject(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "mailto:admin@example.com";
  if (trimmed.startsWith("mailto:") || trimmed.startsWith("https://")) {
    return trimmed;
  }
  return `mailto:${trimmed}`;
}

const VAPID_PUBLIC = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
const VAPID_PRIVATE = process.env.VAPID_PRIVATE_KEY ?? "";
const VAPID_SUBJECT = normalizeVapidSubject(
  process.env.VAPID_SUBJECT ?? "mailto:admin@example.com"
);
const CRON_SECRET = process.env.CRON_SECRET ?? "";

if (VAPID_PUBLIC && VAPID_PRIVATE) {
  setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC, VAPID_PRIVATE);
}

function isAuthorized(req: Request): boolean {
  if (!CRON_SECRET) return false;
  const authHeader = req.headers.get("authorization");
  const headerSecret = req.headers.get("x-cron-secret");
  return (
    authHeader === `Bearer ${CRON_SECRET}` || headerSecret === CRON_SECRET
  );
}

type PendingCounts = {
  pendingApprovals: number;
  openTasks: number;
  source: "household_state" | "normalized_tables" | "none";
};

function countFromStatusLists(
  tasks: Array<{ status?: string }>,
  redemptions: Array<{ status?: string }>
): Omit<PendingCounts, "source"> {
  const openTasks = tasks.filter(
    (t) =>
      t.status === "open" ||
      t.status === "assigned" ||
      t.status === "pending" ||
      t.status === "todo"
  ).length;

  const pendingTaskApprovals = tasks.filter(
    (t) =>
      t.status === "completed" ||
      t.status === "pending_approval" ||
      t.status === "awaiting_approval"
  ).length;

  const pendingRedemptions = redemptions.filter(
    (r) =>
      r.status === "requested" ||
      r.status === "pending" ||
      r.status === "pending_approval"
  ).length;

  return {
    openTasks,
    pendingApprovals: pendingTaskApprovals + pendingRedemptions,
  };
}

async function getPendingCounts(
  supabase: SupabaseClient,
  householdId: string
): Promise<PendingCounts> {
  // 1) Normalisierte Tabellen prüfen
  const [choreRes, householdTasksRes, redemptionsRes] = await Promise.all([
    supabase
      .from("chore_tasks")
      .select("status")
      .eq("household_id", householdId),
    supabase
      .from("household_tasks")
      .select("status")
      .eq("household_id", householdId),
    supabase
      .from("reward_redemptions")
      .select("status")
      .eq("household_id", householdId),
  ]);

  const hasNormalizedError =
    Boolean(choreRes.error) && Boolean(householdTasksRes.error);

  if (!hasNormalizedError) {
    const tasks = [
      ...(choreRes.error ? [] : (choreRes.data ?? [])),
      ...(householdTasksRes.error ? [] : (householdTasksRes.data ?? [])),
    ];
    const redemptions = redemptionsRes.error ? [] : (redemptionsRes.data ?? []);

    if (tasks.length > 0 || redemptions.length > 0) {
      return {
        ...countFromStatusLists(tasks, redemptions),
        source: "normalized_tables",
      };
    }
  }

  // 2) Fallback: household_state (JSON-Blob)
  const stateRes = await supabase
    .from("household_state")
    .select("state")
    .eq("household_id", householdId)
    .maybeSingle();

  if (!stateRes.error && stateRes.data?.state) {
    const state = stateRes.data.state as {
      tasks?: Array<{ status?: string }>;
      chores?: Array<{ status?: string }>;
      redemptions?: Array<{ status?: string }>;
    };
    const tasks = [
      ...(Array.isArray(state.tasks) ? state.tasks : []),
      ...(Array.isArray(state.chores) ? state.chores : []),
    ];
    const redemptions = Array.isArray(state.redemptions) ? state.redemptions : [];

    return {
      ...countFromStatusLists(tasks, redemptions),
      source: "household_state",
    };
  }

  // Wenn Tabellen existieren, aber leer sind -> kein Blind-Versand
  if (!hasNormalizedError || !redemptionsRes.error) {
    return { pendingApprovals: 0, openTasks: 0, source: "normalized_tables" };
  }

  return { pendingApprovals: 0, openTasks: 0, source: "none" };
}

export async function GET(req: Request) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!VAPID_PUBLIC || !VAPID_PRIVATE) {
    return NextResponse.json({ error: "VAPID not configured" }, { status: 500 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!supabaseUrl || !serviceKey) {
    return NextResponse.json(
      { error: "Supabase service key missing" },
      { status: 500 }
    );
  }

  const url = new URL(req.url);
  const mode = url.searchParams.get("mode") ?? "digest";
  const householdId = url.searchParams.get("householdId") ?? "default";

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const counts = await getPendingCounts(supabase, householdId);

  if (counts.source === "none") {
    return NextResponse.json({
      ok: true,
      mode,
      sent: 0,
      cleaned: 0,
      skipped: "no_state_source",
      counts,
    });
  }

  if (mode === "parent_pending" && counts.pendingApprovals === 0) {
    return NextResponse.json({
      ok: true,
      mode,
      sent: 0,
      cleaned: 0,
      skipped: "no_pending_approvals",
      counts,
    });
  }

  if (
    mode !== "parent_pending" &&
    counts.openTasks === 0 &&
    counts.pendingApprovals === 0
  ) {
    return NextResponse.json({
      ok: true,
      mode,
      sent: 0,
      cleaned: 0,
      skipped: "nothing_open",
      counts,
    });
  }

  const payload =
    mode === "parent_pending"
      ? {
          title: "Haushalt – Freigaben prüfen",
          body: `${counts.pendingApprovals} erledigte Aufgabe(n) oder Wunsch/Wünsche warten auf Bestätigung.`,
          tag: "cron-parent-pending",
          url: "/",
        }
      : {
          title: "Tages-Check Haushalt",
          body: `${counts.openTasks} offene Aufgabe(n) und ${counts.pendingApprovals} Freigabe(n) im Haushalt.`,
          tag: "cron-daily-digest",
          url: "/",
        };

  const query = supabase
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth, role")
    .eq("household_id", householdId);

  const { data: subs, error } =
    mode === "parent_pending"
      ? await query.eq("role", "parent")
      : await query;

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const staleIds: string[] = [];
  let sent = 0;

  await Promise.all(
    (subs ?? []).map(async (sub) => {
      try {
        await sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          JSON.stringify(payload)
        );
        sent += 1;
      } catch (err: unknown) {
        const statusCode =
          typeof err === "object" && err !== null && "statusCode" in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          staleIds.push(sub.id);
        }
      }
    })
  );

  if (staleIds.length > 0) {
    await supabase.from("push_subscriptions").delete().in("id", staleIds);
  }

  return NextResponse.json({
    ok: true,
    mode,
    sent,
    cleaned: staleIds.length,
    counts,
  });
}