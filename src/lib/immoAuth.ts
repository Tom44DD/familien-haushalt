import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import type { AuthSession } from "@/lib/authSession";
import { isImmoOwnerSession } from "@/lib/authSession";

export async function getVerifiedImmoSession(): Promise<AuthSession | null> {
  const url = (
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL
  )?.trim();
  const anonKey = (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  )?.trim();

  if (!url || !anonKey) {
    if (process.env.NODE_ENV !== "production") {
      console.warn("[immoAuth] Missing Supabase URL or anon/publishable key");
    }
    return null;
  }

  const cookieStore = await cookies();
  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Server Component read-only cookie context
        }
      },
    },
  });

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user || !user.email) {
    if (process.env.NODE_ENV !== "production") {
      console.warn("[immoAuth] getUser failed or missing email:", error?.message);
    }
    return null;
  }

  if (!user.email_confirmed_at) {
    if (process.env.NODE_ENV !== "production") {
      console.warn("[immoAuth] email_confirmed_at missing for:", user.email);
    }
    return null;
  }

  const session: AuthSession = {
    userId: user.id,
    email: user.email,
    memberId: "tom",
    role: "parent",
  };

  const allowed = isImmoOwnerSession(session);
  if (!allowed && process.env.NODE_ENV !== "production") {
    console.warn("[immoAuth] isImmoOwnerSession rejected:", {
      userId: session.userId,
      email: session.email,
      expectedUserId: process.env.IMMO_OWNER_USER_ID,
      expectedEmail: process.env.IMMO_OWNER_EMAIL,
    });
  }

  return allowed ? session : null;
}