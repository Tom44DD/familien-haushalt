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

function getInitialUrlError(): string | null {
  if (typeof window === "undefined") return null;
  const urlError = new URLSearchParams(window.location.search).get("error");
  if (urlError === "auth_config") {
    return "Auth-Konfiguration unvollständig (Code oder Supabase-Env fehlt).";
  }
  if (urlError === "exchange_failed") {
    return "Login-Link konnte nicht in eine Session getauscht werden. Bitte erneut anfordern.";
  }
  return null;
}

export default function ImmobilienLoginPage() {
  const router = useRouter();
  const supabase = useMemo(() => getBrowserSupabase(), []);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"password" | "magic">("password");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(getInitialUrlError);
  const [currentUserEmail, setCurrentUserEmail] = useState<string | null>(null);

  useEffect(() => {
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
      setError(
        "Supabase-Client ist nicht konfiguriert (NEXT_PUBLIC_SUPABASE_URL / ANON_KEY)."
      );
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
          setError(
            "E-Mail ist noch nicht bestätigt. Bitte Bestätigungslink im Postfach öffnen."
          );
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
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        cleanEmail,
        { redirectTo }
      );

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
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center bg-slate-950 p-6 text-slate-100">
      <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold">Immobilien-Login</h1>
          <p className="text-sm text-slate-400">
            Nur für den verifizierten Eigentümer-Account (Warthaer Str. 14, WE 14).
          </p>
        </div>

        {currentUserEmail && (
          <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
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
            className={`rounded-xl border px-3 py-1.5 ${
              mode === "password"
                ? "border-emerald-500/50 bg-emerald-500/15 font-semibold text-emerald-300"
                : "border-slate-800 text-slate-400 hover:text-white"
            }`}
          >
            Passwort
          </button>
          <button
            type="button"
            onClick={() => setMode("magic")}
            className={`rounded-xl border px-3 py-1.5 ${
              mode === "magic"
                ? "border-emerald-500/50 bg-emerald-500/15 font-semibold text-emerald-300"
                : "border-slate-800 text-slate-400 hover:text-white"
            }`}
          >
            Magic Link
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1">
            <label className="block text-sm text-slate-300" htmlFor="immo-email">
              Echte E-Mail-Adresse
            </label>
            <input
              id="immo-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@domain.de"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
            />
          </div>

          {mode === "password" && (
            <div className="space-y-1">
              <label className="block text-sm text-slate-300" htmlFor="immo-password">
                Passwort
              </label>
              <input
                id="immo-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              />
            </div>
          )}

          {error && (
            <p className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">
              {error}
            </p>
          )}
          {message && (
            <p className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300">
              {message}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
          >
            {loading
              ? "Bitte warten…"
              : mode === "password"
                ? "Einloggen"
                : "Magic Link senden"}
          </button>
        </form>

        {mode === "password" && (
          <button
            type="button"
            onClick={handleResetPassword}
            disabled={loading}
            className="text-xs text-slate-400 underline hover:text-slate-200"
          >
            Passwort vergessen / setzen
          </button>
        )}
      </div>
    </main>
  );
}