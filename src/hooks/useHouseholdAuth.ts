"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { getSupabaseClient } from "@/lib/supabase";

const PARENT_UNLOCK_KEY = "familien_haushalt_parent_unlocked_v1";

export function useHouseholdAuth() {
  const supabase = useMemo(() => getSupabaseClient(), []);
  const [authReady, setAuthReady] = useState(!supabase);
  const [session, setSession] = useState<Session | null>(null);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);

  useEffect(() => {
    if (!supabase) return;

    let active = true;

    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (!error) {
        setSession(data.session ?? null);
      }
      setAuthReady(true);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession ?? null);
      setAuthReady(true);
    });

    return () => {
      active = false;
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

      setLoginLoading(true);
      setLoginError("");

      try {
        const { error } = await supabase.auth.signInWithPassword({
          email: loginEmail.trim(),
          password: loginPassword,
        });
        if (error) {
          setLoginError(error.message || "Anmeldung fehlgeschlagen.");
        } else {
          setLoginPassword("");
        }
      } catch {
        setLoginError("Anmeldung fehlgeschlagen.");
      } finally {
        setLoginLoading(false);
      }
    },
    [supabase, loginEmail, loginPassword]
  );

  const handleSignOut = useCallback(async () => {
    window.sessionStorage.removeItem(PARENT_UNLOCK_KEY);
    if (supabase) {
      await supabase.auth.signOut();
    }
  }, [supabase]);

  return {
    supabaseConfigured: Boolean(supabase),
    authReady,
    session,
    userEmail: session?.user?.email ?? null,
    loginEmail,
    setLoginEmail,
    loginPassword,
    setLoginPassword,
    loginError,
    loginLoading,
    handleLogin,
    handleSignOut,
  };
}