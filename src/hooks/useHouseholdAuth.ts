"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { resolveLoginIdentifierToEmail } from "@/lib/householdAuthMap";
import { getSupabaseClient } from "@/lib/supabase";

const PARENT_UNLOCK_KEY = "familien_haushalt_parent_unlocked_v1";
const SESSION_CHECK_TIMEOUT_MS = 5000;

export function useHouseholdAuth() {
  const supabase = useMemo(() => getSupabaseClient(), []);
  const [authReady, setAuthReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [loginUsername, setLoginUsername] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);

  useEffect(() => {
    if (!supabase) return;

    let active = true;

    const timeoutId = window.setTimeout(() => {
      if (!active) return;
      setAuthReady(true);
    }, SESSION_CHECK_TIMEOUT_MS);

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return;
        if (!error) {
          setSession(data.session ?? null);
        }
      })
      .catch(() => {
        if (!active) return;
        setSession(null);
      })
      .finally(() => {
        if (!active) return;
        window.clearTimeout(timeoutId);
        setAuthReady(true);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      window.clearTimeout(timeoutId);
      setSession(nextSession ?? null);
      setAuthReady(true);
    });

    return () => {
      active = false;
      window.clearTimeout(timeoutId);
      subscription.unsubscribe();
    };
  }, [supabase]);

  const handleLogin = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!supabase) {
        setLoginError("Supabase ist in dieser Umgebung nicht konfiguriert.");
        return;
      }

      const resolvedEmail = resolveLoginIdentifierToEmail(loginUsername);
      if (!resolvedEmail) {
        setLoginError("Bitte einen Benutzernamen eingeben.");
        return;
      }

      setLoginLoading(true);
      setLoginError("");

      try {
        const { error } = await supabase.auth.signInWithPassword({
          email: resolvedEmail,
          password: loginPassword,
        });
        if (error) {
          setLoginError("Benutzername oder Kennwort ist falsch.");
        } else {
          setLoginPassword("");
        }
      } catch {
        setLoginError("Anmeldung fehlgeschlagen.");
      } finally {
        setLoginLoading(false);
      }
    },
    [supabase, loginUsername, loginPassword]
  );

  const handleSignOut = useCallback(async () => {
    try {
      window.sessionStorage.removeItem(PARENT_UNLOCK_KEY);
    } catch {
      // Storage ggf. blockiert
    }
    if (supabase) {
      try {
        await supabase.auth.signOut();
      } catch {
        // Lokalen State trotzdem zurücksetzen
      }
    }
    setSession(null);
    setAuthReady(true);
  }, [supabase]);

  return {
    supabaseConfigured: Boolean(supabase),
    authReady,
    session,
    userEmail: session?.user?.email ?? null,
    loginUsername,
    setLoginUsername,
    loginPassword,
    setLoginPassword,
    loginError,
    loginLoading,
    handleLogin,
    handleSignOut,
  };
}