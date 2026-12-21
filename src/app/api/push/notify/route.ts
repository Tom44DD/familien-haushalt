import { NextResponse } from "next/server";
import { sendNotification, setVapidDetails } from "web-push";
import { createClient } from "@supabase/supabase-js";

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
    };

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
const NOTIFY_SECRET = process.env.PUSH_NOTIFY_SECRET ?? process.env.CRON_SECRET ?? "";

if (VAPID_PUBLIC && VAPID_PRIVATE) {
  setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC, VAPID_PRIVATE);
}

function isAuthorized(req: Request): boolean {
  if (!NOTIFY_SECRET) return false;
  const authHeader = req.headers.get("authorization");
  const headerSecret = req.headers.get("x-push-secret");
  return (
    authHeader === `Bearer ${NOTIFY_SECRET}` || headerSecret === NOTIFY_SECRET
  );
}

export async function POST(req: Request) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!VAPID_PUBLIC || !VAPID_PRIVATE) {
    return NextResponse.json({ error: "VAPID not configured" }, { status: 500 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!supabaseUrl || !serviceKey) {
    return NextResponse.json({ error: "Supabase service key missing" }, { status: 500 });
  }

  let body: NotifyBody;
  try {
    body = (await req.json()) as NotifyBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const householdId = body.householdId ?? "default";
  let query = supabase
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("household_id", householdId);
  let payload = { title: "Haushalt", body: "", tag: "household", url: "/" };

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
  } else {
    return NextResponse.json({ error: "Unsupported event" }, { status: 400 });
  }

  const { data: subs, error } = await query;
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

  return NextResponse.json({ ok: true, sent, cleaned: staleIds.length });
}