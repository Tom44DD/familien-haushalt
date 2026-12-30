import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

type PushSubscriptionPayload = {
  endpoint: string;
  keys?: {
    p256dh?: string;
    auth?: string;
  };
};

type SubscribeRequestBody = {
  action?: "subscribe" | "unsubscribe";
  householdId?: string;
  memberId: string;
  role: "parent" | "child";
  subscription?: PushSubscriptionPayload;
  endpoint?: string;
};

function getServiceClient() {
  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  if (!supabaseUrl || !serviceKey) return null;
  return createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function verifyBearerIfPresent(req: Request): Promise<boolean> {
  const authHeader = req.headers.get("authorization");
  if (!authHeader) return true;

  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match) return false;

  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
  const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim();
  if (!supabaseUrl || !anonKey) return true;

  const token = match[1].trim();
  if (!token) return false;

  const authClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await authClient.auth.getUser(token);
  return !error && Boolean(data.user);
}

export async function POST(req: Request) {
  if (!(await verifyBearerIfPresent(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = getServiceClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase service key missing" },
      { status: 500 }
    );
  }

  let body: SubscribeRequestBody;
  try {
    body = (await req.json()) as SubscribeRequestBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const action = body.action ?? "subscribe";
  const householdId = (body.householdId || "default").trim();
  const memberId = body.memberId?.trim();
  const role = body.role;

  if (!memberId || (role !== "parent" && role !== "child")) {
    return NextResponse.json(
      { error: "Invalid memberId or role" },
      { status: 400 }
    );
  }

  if (action === "unsubscribe") {
    const endpoint =
      body.endpoint?.trim() || body.subscription?.endpoint?.trim();
    if (!endpoint) {
      return NextResponse.json({ error: "Missing endpoint" }, { status: 400 });
    }

    const { error } = await supabase
      .from("push_subscriptions")
      .delete()
      .eq("endpoint", endpoint)
      .eq("household_id", householdId)
      .eq("member_id", memberId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, action: "unsubscribed" });
  }

  const endpoint = body.subscription?.endpoint?.trim();
  const p256dh = body.subscription?.keys?.p256dh?.trim();
  const auth = body.subscription?.keys?.auth?.trim();

  if (!endpoint || !p256dh || !auth) {
    return NextResponse.json(
      { error: "Incomplete push subscription keys" },
      { status: 400 }
    );
  }

  const userAgent = req.headers.get("user-agent") ?? null;
  const nowIso = new Date().toISOString();

  const { error } = await supabase.from("push_subscriptions").upsert(
    {
      household_id: householdId,
      member_id: memberId,
      role,
      endpoint,
      p256dh,
      auth,
      user_agent: userAgent,
      updated_at: nowIso,
    },
    { onConflict: "endpoint" }
  );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Verwaiste Endpoints desselben Members/Haushalts entfernen, falls ein Gerät neu subscribed hat
  const { error: cleanupError } = await supabase
    .from("push_subscriptions")
    .delete()
    .eq("household_id", householdId)
    .eq("member_id", memberId)
    .neq("endpoint", endpoint);

  if (cleanupError) {
    console.warn("[push/subscribe] stale member endpoint cleanup failed", {
      householdId,
      memberId,
      error: cleanupError.message,
    });
  }

  return NextResponse.json({
    ok: true,
    action: "subscribed",
    householdId,
    memberId,
  });
}