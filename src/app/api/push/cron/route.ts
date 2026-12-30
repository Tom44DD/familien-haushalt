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

let vapidFingerprint = "";

function ensureVapidConfigured(): { ok: boolean; error?: string } {
  const publicKey = (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "").trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY ?? "").trim();
  const subject = normalizeVapidSubject(
    process.env.VAPID_SUBJECT ?? "mailto:admin@example.com"
  );

  if (!publicKey || !privateKey) {
    return { ok: false, error: "VAPID not configured" };
  }

  const nextFingerprint = `${subject}|${publicKey}|${privateKey.slice(0, 8)}`;
  if (vapidFingerprint !== nextFingerprint) {
    setVapidDetails(subject, publicKey, privateKey);
    vapidFingerprint = nextFingerprint;
  }

  return { ok: true };
}

function isAuthorized(req: Request): boolean {
  const cronSecret = (process.env.CRON_SECRET ?? "").trim();
  if (!cronSecret) return false;
  const authHeader = req.headers.get("authorization")?.trim();
  const headerSecret = req.headers.get("x-cron-secret")?.trim();
  return (
    authHeader === `Bearer ${cronSecret}` || headerSecret === cronSecret
  );
}

type PendingCounts = {
  pendingApprovals: number;
  openTasks: number;
  source: "normalized_tables" | "none";
};

function getBerlinDateKey(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function countFromStatusLists(
  tasks: Array<{ status?: string | null }>,
  redemptions: Array<{ status?: string | null }>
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

async function isStreakPaused(
  supabase: SupabaseClient,
  householdId: string,
  todayKey: string
): Promise<boolean> {
  const { data, error } = await supabase
    .from("household_state")
    .select("streak_paused, streak_paused_until")
    .eq("id", householdId)
    .maybeSingle();

  if (error || !data) return false;
  if (!data.streak_paused) return false;
  if (!data.streak_paused_until) return true;
  return String(data.streak_paused_until).slice(0, 10) >= todayKey;
}

async function getPendingCounts(
  supabase: SupabaseClient
): Promise<PendingCounts> {
  const [choreRes, householdTasksRes, redemptionsRes] = await Promise.all([
    supabase.from("chore_tasks").select("status"),
    supabase.from("household_tasks").select("status"),
    supabase.from("reward_redemptions").select("status"),
  ]);

  const allFailed =
    Boolean(choreRes.error) &&
    Boolean(householdTasksRes.error) &&
    Boolean(redemptionsRes.error);

  if (allFailed) {
    return { pendingApprovals: 0, openTasks: 0, source: "none" };
  }

  const tasks = [
    ...(choreRes.error ? [] : (choreRes.data ?? [])),
    ...(householdTasksRes.error ? [] : (householdTasksRes.data ?? [])),
  ];
  const redemptions = redemptionsRes.error ? [] : (redemptionsRes.data ?? []);

  return {
    ...countFromStatusLists(tasks, redemptions),
    source: "normalized_tables",
  };
}

async function tryAcquireDispatchLock(
  supabase: SupabaseClient,
  key: string
): Promise<{ acquired: boolean; error?: string }> {
  const { error } = await supabase
    .from("push_dispatch_log")
    .insert({ key, created_at: new Date().toISOString() });

  if (!error) return { acquired: true };
  if (error.code === "23505") return { acquired: false };
  return { acquired: false, error: error.message };
}

export async function GET(req: Request) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const vapid = ensureVapidConfigured();
  if (!vapid.ok) {
    return NextResponse.json({ error: vapid.error }, { status: 500 });
  }

  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  if (!supabaseUrl || !serviceKey) {
    return NextResponse.json(
      { error: "Supabase service key missing" },
      { status: 500 }
    );
  }

  const url = new URL(req.url);
  const mode = (url.searchParams.get("mode") ?? "digest").trim();
  const householdId = (url.searchParams.get("householdId") ?? "default").trim();
  const force = url.searchParams.get("force") === "1";
  const todayKey = getBerlinDateKey();

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (mode !== "parent_pending") {
    const paused = await isStreakPaused(supabase, householdId, todayKey);
    if (paused) {
      return NextResponse.json({
        ok: true,
        mode,
        householdId,
        subscriptionsFound: 0,
        sent: 0,
        cleaned: 0,
        failed: 0,
        skipped: "streak_paused",
      });
    }
  }

  const counts = await getPendingCounts(supabase);

  if (counts.source === "none") {
    return NextResponse.json({
      ok: true,
      mode,
      householdId,
      subscriptionsFound: 0,
      sent: 0,
      cleaned: 0,
      failed: 0,
      skipped: "no_state_source",
      counts,
    });
  }

  if (mode === "parent_pending" && counts.pendingApprovals === 0) {
    return NextResponse.json({
      ok: true,
      mode,
      householdId,
      subscriptionsFound: 0,
      sent: 0,
      cleaned: 0,
      failed: 0,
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
      householdId,
      subscriptionsFound: 0,
      sent: 0,
      cleaned: 0,
      failed: 0,
      skipped: "nothing_open",
      counts,
    });
  }

  const dispatchKey = `cron:${mode}:${householdId}:${todayKey}`;
  if (!force) {
    const lock = await tryAcquireDispatchLock(supabase, dispatchKey);
    if (lock.error) {
      return NextResponse.json({ error: lock.error }, { status: 500 });
    }
    if (!lock.acquired) {
      return NextResponse.json({
        ok: true,
        mode,
        householdId,
        subscriptionsFound: 0,
        sent: 0,
        cleaned: 0,
        failed: 0,
        skipped: "deduplicated",
        dispatchKey,
        counts,
      });
    }
  }

  const payload =
    mode === "parent_pending"
      ? {
          title: "Haushalt – Freigaben prüfen",
          body: `${counts.pendingApprovals} erledigte Aufgabe(n) oder Wunsch/Wünsche warten auf Bestätigung.`,
          tag: "cron-parent-pending",
          renotify: true,
          url: "/",
        }
      : {
          title: "Tages-Check Haushalt",
          body: `${counts.openTasks} offene Aufgabe(n) und ${counts.pendingApprovals} Freigabe(n) im Haushalt.`,
          tag: "cron-daily-digest",
          renotify: true,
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

  const staleIdSet = new Set<string>();
  const errors: Array<{ id: string; statusCode?: number; message: string }> = [];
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
        const record =
          typeof err === "object" && err !== null
            ? (err as {
                statusCode?: unknown;
                status?: unknown;
                body?: unknown;
                message?: unknown;
              })
            : {};
        const statusCode =
          Number(record.statusCode ?? record.status ?? 0) || undefined;

        if (statusCode === 404 || statusCode === 410) {
          staleIdSet.add(sub.id);
        } else {
          const message =
            typeof record.message === "string"
              ? record.message
              : record.body !== undefined
                ? String(record.body)
                : "Unknown push error";
          errors.push({ id: sub.id, statusCode, message });
          console.error("push_send_failed", {
            subId: sub.id,
            statusCode,
            body: record.body,
          });
        }
      }
    })
  );

  const staleIds = Array.from(staleIdSet);
  let deleteError: string | null = null;

  if (staleIds.length > 0) {
    const { error: delErr } = await supabase
      .from("push_subscriptions")
      .delete()
      .in("id", staleIds);

    if (delErr) {
      deleteError = delErr.message;
      console.error("push_stale_delete_failed", {
        staleIds,
        error: delErr.message,
      });
    }
  }

  return NextResponse.json({
    ok: true,
    mode,
    householdId,
    dispatchKey,
    subscriptionsFound: (subs ?? []).length,
    sent,
    cleaned: deleteError ? 0 : staleIds.length,
    failed: errors.length,
    errors,
    ...(deleteError ? { deleteError } : {}),
    counts,
  });
}