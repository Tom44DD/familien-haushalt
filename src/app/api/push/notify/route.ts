import { NextResponse } from "next/server";
import { sendNotification, setVapidDetails } from "web-push";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

type StreakLike = {
  enabled?: boolean;
  paused?: boolean;
  pausedUntil?: string;
};

type TaskLike = {
  cadence?: string;
  status?: string;
  assigneeId?: string;
  streak?: StreakLike;
};

type HouseholdStateLike = {
  tasks?: TaskLike[];
  streakPaused?: boolean;
  streakPausedUntil?: string;
};

type NotifyBody =
  | {
      event: "task_completed";
      actorName: string;
      taskTitle: string;
      householdId?: string;
    }
  | {
      event: "reward_requested";
      actorName: string;
      label: string;
      householdId?: string;
    }
  | {
      event: "task_assigned";
      assigneeId: string;
      taskTitle: string;
      assignedBy: string;
      householdId?: string;
    }
  | {
      event: "daily_completed";
      memberId?: string;
      childName?: string;
      completedCount?: number;
      dateKey?: string;
      householdId?: string;
    }
  | {
      event: "streak_milestone" | "streak_completed";
      memberId?: string;
      childName?: string;
      streakTitle?: string;
      streakCount?: number;
      targetDays?: number;
      rewardText?: string;
      cycleKey?: string;
      householdId?: string;
    };

function normalizeVapidSubject(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "mailto:admin@example.com";
  if (trimmed.startsWith("mailto:") || trimmed.startsWith("https://")) {
    return trimmed;
  }
  return `mailto:${trimmed}`;
}

function getBerlinTodayKey(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function isPauseActive(
  paused: boolean | undefined,
  pausedUntil: string | undefined,
  todayKey: string
): boolean {
  if (!paused) return false;
  if (!pausedUntil) return true;
  return todayKey <= pausedUntil;
}

function isTaskStreakPausedNow(
  task: TaskLike,
  rawState: HouseholdStateLike,
  todayKey: string
): boolean {
  const streak = task.streak;
  if (!streak?.enabled) return false;
  if (isPauseActive(rawState.streakPaused, rawState.streakPausedUntil, todayKey)) {
    return true;
  }
  return isPauseActive(streak.paused, streak.pausedUntil, todayKey);
}

let vapidConfiguredKey = "";

function ensureVapidConfigured(): { ok: boolean; error?: string } {
  const publicKey = (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "").trim();
  const privateKey = (
    process.env.VAPID_PRIVATE_KEY ??
    process.env.NEXT_PUBLIC_VAPID_PRIVATE_KEY ??
    ""
  ).trim();
  const subject = normalizeVapidSubject(
    process.env.VAPID_SUBJECT ?? "mailto:admin@example.com"
  );

  if (!publicKey || !privateKey) {
    return { ok: false, error: "VAPID not configured" };
  }

  const fingerprint = `${subject}|${publicKey}|${privateKey.slice(0, 8)}`;
  if (vapidConfiguredKey !== fingerprint) {
    setVapidDetails(subject, publicKey, privateKey);
    vapidConfiguredKey = fingerprint;
  }

  return { ok: true };
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.get("authorization");
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1] : null;
}

async function isAuthorized(
  req: Request,
  supabase: SupabaseClient
): Promise<{ ok: boolean; viaSecret: boolean }> {
  const notifySecret = (
    process.env.PUSH_NOTIFY_SECRET ??
    process.env.CRON_SECRET ??
    ""
  ).trim();
  const token = extractBearerToken(req);
  const headerSecret = req.headers.get("x-push-secret")?.trim();

  if (notifySecret && (token === notifySecret || headerSecret === notifySecret)) {
    return { ok: true, viaSecret: true };
  }

  if (!token) {
    return { ok: false, viaSecret: false };
  }

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) {
    return { ok: false, viaSecret: false };
  }

  return { ok: true, viaSecret: false };
}

async function verifyDailyTasksCompleted(
  supabase: SupabaseClient,
  householdId: string,
  memberId: string,
  dateKey: string
): Promise<{ verified: boolean; count: number }> {
  const { data, error } = await supabase
    .from("household_state")
    .select("state")
    .eq("household_id", householdId)
    .maybeSingle();

  if (error || !data?.state) {
    return { verified: false, count: 0 };
  }

  const rawState = data.state as HouseholdStateLike;
  const dailyTasks = (rawState.tasks ?? []).filter(
    (t) =>
      t.cadence === "daily" &&
      (t.assigneeId === memberId || t.assigneeId === "any") &&
      !isTaskStreakPausedNow(t, rawState, dateKey)
  );

  if (dailyTasks.length === 0) {
    return { verified: false, count: 0 };
  }

  const allDone = dailyTasks.every((t) => t.status !== "open");
  return { verified: allDone, count: dailyTasks.length };
}

export async function POST(req: Request) {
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

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const auth = await isAuthorized(req, supabase);
  if (!auth.ok) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: NotifyBody;
  try {
    body = (await req.json()) as NotifyBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const householdId = (body.householdId || "default").trim();
  let query = supabase
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("household_id", householdId);
  let payload = { title: "Haushalt", body: "", tag: "household", url: "/" };
  let dedupeKey: string | null = null;

  if (body.event === "task_completed") {
    query = query.eq("role", "parent");
    payload = {
      title: "Aufgabe erledigt",
      body: `${body.actorName} hat „${body.taskTitle}“ zur Freigabe gemeldet.`,
      tag: "task-completed",
      url: "/",
    };
  } else if (body.event === "reward_requested") {
    query = query.eq("role", "parent");
    payload = {
      title: "Wunsch angefragt",
      body: `${body.actorName} möchte „${body.label}“ einlösen.`,
      tag: "reward-requested",
      url: "/",
    };
  } else if (body.event === "task_assigned") {
    query = query.eq("member_id", body.assigneeId);
    payload = {
      title: "Neue Aufgabe zugewiesen",
      body: `${body.assignedBy} hat dir „${body.taskTitle}“ zugewiesen.`,
      tag: `task-assigned-${body.assigneeId}`,
      url: "/",
    };
  } else if (body.event === "daily_completed") {
    const memberId = (body.memberId ?? "mia").trim();
    const childName = (body.childName ?? "Mia").trim();
    const dateKey = (body.dateKey ?? getBerlinTodayKey()).trim();

    let completedCount = Math.max(1, Number(body.completedCount) || 1);
    if (!auth.viaSecret) {
      const check = await verifyDailyTasksCompleted(
        supabase,
        householdId,
        memberId,
        dateKey
      );
      if (!check.verified) {
        return NextResponse.json(
          { error: "Daily tasks are not all completed yet" },
          { status: 409 }
        );
      }
      completedCount = check.count;
    }

    dedupeKey = `daily_completed:${householdId}:${memberId}:${dateKey}`;
    const { error: lockError } = await supabase
      .from("push_dispatch_log")
      .insert({ key: dedupeKey });

    if (lockError) {
      if (lockError.code === "23505") {
        return NextResponse.json({
          ok: true,
          sent: 0,
          cleaned: 0,
          deduplicated: true,
        });
      }
      return NextResponse.json({ error: lockError.message }, { status: 500 });
    }

    query = query.eq("member_id", memberId);
    payload = {
      title: `Glückwunsch, ${childName}!`,
      body: `Toll gemacht – alle ${completedCount} täglichen Aufgaben für heute sind erledigt.`,
      tag: `daily-completed-${memberId}`,
      url: "/",
    };
  } else if (
    body.event === "streak_milestone" ||
    body.event === "streak_completed"
  ) {
    const memberId = (body.memberId ?? "mia").trim();
    const childName = (body.childName ?? "Mia").trim();
    const streakTitle = body.streakTitle?.trim();
    const streakCount = Math.max(1, Math.round(Number(body.streakCount) || 1));
    const targetDays = body.targetDays
      ? Math.max(streakCount, Math.round(Number(body.targetDays)))
      : undefined;
    const cycleKey = (body.cycleKey || getBerlinTodayKey()).trim();
    const isCompleted = body.event === "streak_completed";

    dedupeKey = `${body.event}:${householdId}:${memberId}:${streakTitle ?? "goal"}:${streakCount}:${cycleKey}`;
    const { error: lockError } = await supabase
      .from("push_dispatch_log")
      .insert({ key: dedupeKey });

    if (lockError) {
      if (lockError.code === "23505") {
        return NextResponse.json({
          ok: true,
          sent: 0,
          cleaned: 0,
          deduplicated: true,
        });
      }
      return NextResponse.json({ error: lockError.message }, { status: 500 });
    }

    const dayWord = streakCount === 1 ? "Tag" : "Tage";
    const progressPart = isCompleted
      ? `Alle ${targetDays ?? streakCount} Tage sind geschafft!`
      : `${streakCount} ${dayWord}${targetDays ? ` von ${targetDays}` : ""} in Folge geschafft!`;
    const rewardPart = body.rewardText?.trim()
      ? ` Bonus: ${body.rewardText.trim()}.`
      : "";

    query = query.eq("member_id", memberId);
    payload = {
      title: isCompleted
        ? `Streak geschafft, ${childName}!`
        : `Streak-Etappe für ${childName}!`,
      body: `${streakTitle ? `„${streakTitle}“: ` : ""}${progressPart}${rewardPart}`,
      tag: `streak-${body.event}-${memberId}`,
      url: "/",
    };
  } else {
    return NextResponse.json({ error: "Unsupported event" }, { status: 400 });
  }

  const { data: subs, error } = await query;
  if (error) {
    if (dedupeKey) {
      await supabase.from("push_dispatch_log").delete().eq("key", dedupeKey);
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const staleIds: string[] = [];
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
        const statusCode =
          typeof err === "object" && err !== null && "statusCode" in err
            ? Number((err as { statusCode?: number }).statusCode)
            : undefined;
        const message =
          err instanceof Error
            ? err.message
            : typeof err === "object" && err !== null && "body" in err
              ? String((err as { body?: unknown }).body)
              : "Unknown push error";

        if (statusCode === 404 || statusCode === 410) {
          staleIds.push(sub.id);
        } else {
          errors.push({ id: sub.id, statusCode, message });
          console.error("[push/notify] send failed", {
            subId: sub.id,
            statusCode,
            message,
          });
        }
      }
    })
  );

  if (staleIds.length > 0) {
    await supabase.from("push_subscriptions").delete().in("id", staleIds);
  }

  if (dedupeKey && sent === 0) {
    await supabase.from("push_dispatch_log").delete().eq("key", dedupeKey);
  }

  return NextResponse.json({
    ok: true,
    householdId,
    subscriptionsFound: (subs ?? []).length,
    sent,
    cleaned: staleIds.length,
    failed: errors.length,
    errors,
  });
}