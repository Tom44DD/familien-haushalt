"use client";

import Link from "next/link";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AuthGate } from "@/components/AuthGate";
import { CheeseTrackerView } from "@/components/CheeseTrackerView";
import { MealPlanSyncView } from "@/components/MealPlanSyncView";
import { ShoppingListView } from "@/components/ShoppingListView";
import { ShoppingStoresManager } from "@/components/ShoppingStoresManager";
import { useHouseholdAuth } from "@/hooks/useHouseholdAuth";
import {
  fetchLinkedMemberSession,
  type LinkedMemberSession,
} from "@/lib/householdDb";
import {
  fetchShoppingBundle,
  subscribeShoppingRealtime,
} from "@/lib/shoppingDb";
import { getSupabaseClient } from "@/lib/supabase";
import type { ShoppingBundle } from "@/types/shopping";

type ShoppingTab = "list" | "meals" | "stores" | "cheese";

const EMPTY_BUNDLE: ShoppingBundle = {
  stores: [],
  pantryItems: [],
  items: [],
  recipes: [],
  mealPlanEntries: [],
};

const TAB_LABELS: Record<ShoppingTab, string> = {
  list: "Einkaufsliste",
  meals: "Essensplan",
  stores: "Märkte",
  cheese: "Käse-Tracker",
};

function readInitialTab(): ShoppingTab {
  if (typeof window === "undefined") return "list";
  const tab = new URLSearchParams(window.location.search).get("tab");
  if (tab === "meals" || tab === "stores" || tab === "cheese") return tab;
  return "list";
}

export default function EinkaufenPage() {
  const auth = useHouseholdAuth();
  const supabase = useMemo(() => getSupabaseClient(), []);

  const [session, setSession] = useState<LinkedMemberSession | null>(null);
  const [memberLabel, setMemberLabel] = useState<string>("");
  const [authLoading, setAuthLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<ShoppingTab>(readInitialTab);

  const [bundle, setBundle] = useState<ShoppingBundle>(EMPTY_BUNDLE);
  const [bundleLoading, setBundleLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const sessionUserId = auth.session?.user?.id ?? null;

  const loadSession = useCallback(async () => {
    if (!supabase) {
      setErrorMsg("Supabase-Client ist nicht konfiguriert.");
      setAuthLoading(false);
      return;
    }
    try {
      const linked = await fetchLinkedMemberSession(supabase);
      setSession(linked);
      if (linked) {
        const { data: member } = await supabase
          .from("household_members")
          .select("name")
          .eq("id", linked.memberId)
          .maybeSingle();
        setMemberLabel(
          (member?.name as string | undefined) ?? linked.memberId
        );
      } else {
        setMemberLabel("");
      }
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Benutzer-Sitzung konnte nicht geladen werden."
      );
    } finally {
      setAuthLoading(false);
    }
  }, [supabase]);

  const loadBundle = useCallback(async () => {
    if (!supabase) return;
    try {
      const next = await fetchShoppingBundle(supabase);
      setBundle(next);
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Einkaufsdaten konnten nicht geladen werden."
      );
    } finally {
      setBundleLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    if (!auth.authReady) return;
    void loadSession();
  }, [auth.authReady, sessionUserId, loadSession]);

  const linkedUserId = session?.userId ?? null;
  const linkedMemberId = session?.memberId ?? null;

  useEffect(() => {
    if (!supabase || !linkedUserId || !linkedMemberId) return;
    void loadBundle();
    const unsubscribe = subscribeShoppingRealtime(supabase, () => {
      void loadBundle();
    });
    return unsubscribe;
  }, [supabase, linkedUserId, linkedMemberId, loadBundle]);

  const activeStoreId = useMemo(() => {
    const def = bundle.stores.find((s) => s.isDefault) ?? bundle.stores[0];
    return def?.id ?? null;
  }, [bundle.stores]);

  const openDiscussionCount = useMemo(
    () =>
      bundle.items.filter((item) => !item.checked && item.needsDiscussion)
        .length,
    [bundle.items]
  );

  if (!auth.authReady || authLoading) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-8 text-sm text-slate-400">
        Sitzung wird geladen…
      </main>
    );
  }

  if (!supabase) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-8">
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
          Supabase-Konfiguration fehlt (NEXT_PUBLIC_SUPABASE_URL / Key).
        </div>
      </main>
    );
  }

  if (auth.supabaseConfigured && !auth.session) {
    return (
      <AuthGate
        username={auth.loginUsername}
        password={auth.loginPassword}
        error={auth.loginError}
        loading={auth.loginLoading}
        onUsernameChange={auth.setLoginUsername}
        onPasswordChange={auth.setLoginPassword}
        onSubmit={auth.handleLogin}
      />
    );
  }

  if (!session) {
    return (
      <main className="mx-auto flex max-w-4xl flex-col gap-3 px-4 py-8">
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 text-sm text-amber-200">
          Dein Konto ist angemeldet, aber noch keinem Haushaltsmitglied in{" "}
          <code className="font-mono text-amber-100">household_user_links</code>{" "}
          zugeordnet.
          {errorMsg ? ` (${errorMsg})` : ""}
        </div>
        <Link
          href="/"
          className="w-fit rounded-lg border border-slate-700 bg-slate-800/80 px-3.5 py-1.5 text-sm font-medium text-slate-100 hover:bg-slate-700"
        >
          Zur Startseite
        </Link>
      </main>
    );
  }

  const isChild = session.role === "child";
  const effectiveTab: ShoppingTab =
    isChild && activeTab !== "list" ? "list" : activeTab;
  const visibleTabs: ShoppingTab[] = isChild
    ? ["list"]
    : ["list", "meals", "stores", "cheese"];

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-5 px-4 pb-12 pt-6 text-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/"
          className="text-xs font-medium text-slate-400 transition-colors hover:text-slate-100 hover:underline"
        >
          ← Zurück zum Haushalt
        </Link>
        <span className="text-xs text-slate-400">
          Angemeldet als{" "}
          <strong className={isChild ? "text-pink-300" : "text-slate-200"}>
            {memberLabel || session.memberId}
          </strong>
        </span>
      </div>

      <nav
        aria-label="Einkaufen-Navigation"
        className="flex flex-wrap gap-2 border-b border-slate-800 pb-3"
      >
        {visibleTabs.map((tab) => {
          const isActive = effectiveTab === tab;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors ${
                isActive
                  ? "bg-emerald-500 text-slate-950"
                  : "border border-slate-700 bg-slate-900/80 text-slate-200 hover:bg-slate-800"
              }`}
            >
              {TAB_LABELS[tab]}
              {tab === "list" && openDiscussionCount > 0 && (
                <span
                  className={`ml-1.5 inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                    isActive
                      ? "bg-slate-950 text-amber-300"
                      : "bg-amber-400 text-slate-950"
                  }`}
                >
                  {openDiscussionCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-200">
          {errorMsg}
        </div>
      )}

      <div className="shopping-dark-theme rounded-2xl border border-slate-800 bg-slate-900/60 p-2 sm:p-4 [&_.bg-white]:!border-slate-700/80 [&_.bg-white]:!bg-slate-900/90 [&_.bg-neutral-50]:!border-slate-800 [&_.bg-neutral-50]:!bg-slate-900/60 [&_.bg-neutral-100]:!bg-slate-800 [&_.bg-neutral-900]:!bg-emerald-500 [&_.bg-neutral-900]:!text-slate-950 [&_.border-neutral-200]:!border-slate-700/80 [&_.border-neutral-300]:!border-slate-600 [&_.hover\:bg-neutral-100:hover]:!bg-slate-800 [&_.text-neutral-400]:!text-slate-400 [&_.text-neutral-500]:!text-slate-400 [&_.text-neutral-600]:!text-slate-300 [&_.text-neutral-700]:!text-slate-200 [&_.text-neutral-800]:!text-slate-100 [&_.text-neutral-900]:!text-slate-100 [&_input]:!border-slate-700 [&_input]:!bg-slate-950/70 [&_input]:!text-slate-100 [&_input::placeholder]:!text-slate-500 [&_select]:!border-slate-700 [&_select]:!bg-slate-950/70 [&_select]:!text-slate-100">
        {bundleLoading &&
        effectiveTab !== "list" &&
        effectiveTab !== "cheese" ? (
          <div className="p-4 text-sm text-slate-400">Daten werden geladen…</div>
        ) : (
          <>
            {effectiveTab === "list" && (
              <ShoppingListView supabase={supabase} session={session} />
            )}

            {effectiveTab === "meals" && !isChild && (
              <MealPlanSyncView
                supabase={supabase}
                session={session}
                recipes={bundle.recipes}
                mealPlanEntries={bundle.mealPlanEntries}
                pantryItems={bundle.pantryItems}
                shoppingItems={bundle.items}
                stores={bundle.stores}
                activeStoreId={activeStoreId}
                onSaved={loadBundle}
              />
            )}

            {effectiveTab === "stores" && !isChild && (
              <ShoppingStoresManager
                supabase={supabase}
                session={session}
                stores={bundle.stores}
                onSaved={loadBundle}
              />
            )}

            {effectiveTab === "cheese" && !isChild && (
              <CheeseTrackerView
                supabase={supabase}
                session={session}
                memberLabel={memberLabel}
                onShoppingUpdated={loadBundle}
              />
            )}
          </>
        )}
      </div>
    </main>
  );
}