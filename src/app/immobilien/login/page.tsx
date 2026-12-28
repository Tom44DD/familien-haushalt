"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserClient } from "@supabase/ssr";

function getBrowserSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  )?.trim();

  if (!url || !anonKey) {
    return null;
  }

  return createBrowserClient(url, anonKey);
}

export default function ImmobilienLoginPage() {
  const router = useRouter();
  const supabase = useMemo(() => getBrowserSupabase(), []);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"password" | "magic">("password");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [currentUserEmail, setCurrentUserEmail] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlError = params.get("error");
    if (urlError === "auth_config") {
      setError("Auth-Konfiguration unvollständig (Code oder Supabase-Env fehlt).");
    } else if (urlError === "exchange_failed") {
      setError("Login-Link konnte nicht in eine Session getauscht werden. Bitte erneut anfordern.");
    }

    if (!supabase) return;

    supabase.auth.getUser().then(({ data }) => {
      setCurrentUserEmail(data.user?.email ?? null);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setCurrentUserEmail(session?.user?.email ?? null);
    });

    return () => subscription.unsubscribe();
  }, [supabase]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);

    if (!supabase) {
      setError("Supabase-Client ist nicht konfiguriert (NEXT_PUBLIC_SUPABASE_URL / ANON_KEY).");
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    if (
      !cleanEmail ||
      cleanEmail.endsWith(".local") ||
      cleanEmail.includes("example.invalid")
    ) {
      setError("Bitte eine echte, verifizierte E-Mail-Adresse verwenden.");
      return;
    }

    setLoading(true);
    try {
      if (mode === "password") {
        const { data, error: signInError } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });

        if (signInError) {
          setError(signInError.message);
          return;
        }

        if (!data.user?.email_confirmed_at) {
          setError("E-Mail ist noch nicht bestätigt. Bitte Bestätigungslink im Postfach öffnen.");
          return;
        }

        router.replace("/immobilien");
        router.refresh();
      } else {
        const redirectTo = `${window.location.origin}/auth/callback?next=/immobilien`;
        const { error: otpError } = await supabase.auth.signInWithOtp({
          email: cleanEmail,
          options: { emailRedirectTo: redirectTo },
        });

        if (otpError) {
          setError(otpError.message);
          return;
        }

        setMessage("Magic Link gesendet. Bitte Postfach (und Spam-Ordner) prüfen.");
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleResetPassword() {
    setError(null);
    setMessage(null);

    if (!supabase) {
      setError("Supabase-Client ist nicht konfiguriert.");
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      setError("Bitte zuerst deine E-Mail-Adresse eingeben.");
      return;
    }

    setLoading(true);
    try {
      const redirectTo = `${window.location.origin}/auth/callback?next=/immobilien/login`;
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo,
      });

      if (resetError) {
        setError(resetError.message);
        return;
      }

      setMessage("Link zum Zurücksetzen des Passworts wurde gesendet.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSignOut() {
    if (!supabase) return;
    await supabase.auth.signOut();
    setCurrentUserEmail(null);
    setMessage("Abgemeldet.");
    router.refresh();
  }

  return (
    <main className="mx-auto flex min-h-[70vh] max-w-md flex-col justify-center p-6">
      <div className="space-y-4 rounded-lg border p-6">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold">Immobilien-Login</h1>
          <p className="text-sm text-neutral-500">
            Nur für den verifizierten Eigentümer-Account (Warthaer Str. 14, WE 14).
          </p>
        </div>

        {currentUserEmail && (
          <div className="flex items-center justify-between rounded border bg-neutral-900 px-3 py-2 text-xs text-white">
            <span>Aktive Session: {currentUserEmail}</span>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => {
                  router.replace("/immobilien");
                  router.refresh();
                }}
                className="underline"
              >
                Zu /immobilien
              </button>
              <button type="button" onClick={handleSignOut} className="underline">
                Logout
              </button>
            </div>
          </div>
        )}

        <div className="flex gap-2 text-sm">
          <button
            type="button"
            onClick={() => setMode("password")}
            className={`rounded border px-3 py-1.5 ${
              mode === "password" ? "font-semibold" : "opacity-60"
            }`}
          >
            Passwort
          </button>
          <button
            type="button"
            onClick={() => setMode("magic")}
            className={`rounded border px-3 py-1.5 ${
              mode === "magic" ? "font-semibold" : "opacity-60"
            }`}
          >
            Magic Link
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1">
            <label className="block text-sm" htmlFor="immo-email">
              Echte E-Mail-Adresse
            </label>
            <input
              id="immo-email"
              type="email"
              required
              autoComplete="off"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@domain.de"
              className="w-full rounded border px-3 py-2 text-sm"
            />
          </div>

          {mode === "password" && (
            <div className="space-y-1">
              <label className="block text-sm" htmlFor="immo-password">
                Passwort
              </label>
              <input
                id="immo-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded border px-3 py-2 text-sm"
              />
            </div>
          )}

          {error && <p className="text-sm text-red-600">{error}</p>}
          {message && <p className="text-sm text-emerald-700">{message}</p>}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded bg-neutral-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            {loading ? "Bitte warten…" : mode === "password" ? "Einloggen" : "Magic Link senden"}
          </button>
        </form>

        {mode === "password" && (
          <button
            type="button"
            onClick={handleResetPassword}
            disabled={loading}
            className="text-xs underline opacity-80"
          >
            Passwort vergessen / setzen
          </button>
        )}
      </div>
    </main>
  );
}