import { NextResponse } from "next/server";
import { sendNotification, setVapidDetails } from "web-push";
import { createClient } from "@supabase/supabase-js";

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

  // Optional: falls ihr einen persistierten State in Supabase habt, hier auswerten
  // und nur bei offenen Aufgaben / Redemptions senden.
  const payload =
    mode === "parent_pending"
      ? {
          title: "Haushalt – Freigaben prüfen",
          body: "Es warten ggf. erledigte Aufgaben oder Wünsche auf eure Bestätigung.",
          tag: "cron-parent-pending",
          url: "/",
        }
      : {
          title: "Tages-Check Haushalt",
          body: "Schau kurz in die App, ob noch Aufgaben oder Belohnungen offen sind.",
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

  return NextResponse.json({ ok: true, mode, sent, cleaned: staleIds.length });
}