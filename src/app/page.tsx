"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { INITIAL_HOUSEHOLD_STATE } from "@/data/seed";
import { getSupabaseClient } from "@/lib/supabase";
import {
  fetchHouseholdFromSupabase,
  subscribeHouseholdChanges,
  upsertHouseholdToSupabase,
} from "@/lib/householdDb";
import {
  Cadence,
  ChoreTask,
  HouseholdState,
  RewardType,
} from "@/types/household";

const STORAGE_KEY = "familien_haushalt_v2";
const PIN_HASH_KEY = "familien_haushalt_pin_hash_v1";
const PARENT_UNLOCK_KEY = "familien_haushalt_parent_unlocked_v1";

async function hashPin(pin: string): Promise<string> {
  const data = new TextEncoder().encode(pin);
  const digest = await window.crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function formatReward(task: ChoreTask): string {
  const parts: string[] = [];
  if (task.rewardType === "screen_time_min" || task.rewardType === "both") {
    if (task.screenTimeMin > 0) parts.push(`+${task.screenTimeMin} Min. Spielzeit`);
  }
  if (task.rewardType === "money_eur" || task.rewardType === "both") {
    if (task.moneyEur > 0) parts.push(`+${task.moneyEur.toFixed(2)} €`);
  }
  return parts.length > 0 ? parts.join(" · ") : "Pflicht ohne Bonus";
}

function cadenceLabel(cadence: Cadence): string {
  switch (cadence) {
    case "daily":
      return "Täglich";
    case "weekly":
      return "Wöchentlich";
    case "monthly":
      return "Monatlich";
    case "once":
      return "Einmalig";
  }
}

function sanitizeHouseholdState(raw: unknown): HouseholdState | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as Partial<HouseholdState>;
  if (!Array.isArray(candidate.members) || !Array.isArray(candidate.tasks)) {
    return null;
  }

  return {
    members: candidate.members.map((m) =>
      m.id === "mia" && typeof m.name === "string" && m.name.startsWith("Mia")
        ? { ...m, name: "Mia" }
        : m
    ),
    tasks: candidate.tasks,
    redemptions: Array.isArray(candidate.redemptions) ? candidate.redemptions : [],
  };
}

export default function HomePage() {
  const [state, setState] = useState<HouseholdState>(INITIAL_HOUSEHOLD_STATE);
  const [activeUserId, setActiveUserId] = useState<string>("mia");
  const [filterCadence, setFilterCadence] = useState<Cadence | "all">("all");
  const [hydrated, setHydrated] = useState(false);

  // Sync-Status
  const cloudEnabled = Boolean(getSupabaseClient());
  const [syncStatus, setSyncStatus] = useState<"local" | "syncing" | "live" | "error">("local");
  const [syncError, setSyncError] = useState<string>("");
  const syncInFlightRef = useRef(false);

  // Eltern-PIN-Status
  const [pinHash, setPinHash] = useState<string | null>(null);
  const [parentUnlocked, setParentUnlocked] = useState(false);
  const [pinModalMode, setPinModalMode] = useState<"setup" | "unlock" | null>(null);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState("");
  const [pendingUserId, setPendingUserId] = useState<string | null>(null);

  // Neues To-Do (Eltern-Formular)
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [cadence, setCadence] = useState<Cadence>("weekly");
  const [assigneeId, setAssigneeId] = useState<string>("mia");
  const [rewardType, setRewardType] = useState<RewardType>("screen_time_min");
  const [screenTimeMin, setScreenTimeMin] = useState<number>(15);
  const [moneyEur, setMoneyEur] = useState<number>(0);

  const reloadFromCloud = useCallback(async () => {
    if (!cloudEnabled || syncInFlightRef.current) return;
    syncInFlightRef.current = true;

    try {
      const remote = await fetchHouseholdFromSupabase();
      if (remote) {
        const cleaned = sanitizeHouseholdState(remote) ?? remote;
        setState(cleaned);
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cleaned));
        setSyncError("");
        setSyncStatus("live");
      }
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : "Sync fehlgeschlagen");
      setSyncStatus("error");
    } finally {
      syncInFlightRef.current = false;
    }
  }, [cloudEnabled]);

  const commitState = useCallback(
    async (updater: (prev: HouseholdState) => HouseholdState) => {
      setState((prev) => {
        const next = updater(prev);
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));

        if (cloudEnabled) {
          queueMicrotask(() => {
            setSyncStatus("syncing");
          });
          void upsertHouseholdToSupabase(next)
            .then(() => {
              setSyncError("");
              setSyncStatus("live");
            })
            .catch((err) => {
              setSyncError(err instanceof Error ? err.message : "Speichern fehlgeschlagen");
              setSyncStatus("error");
            });
        }

        return next;
      });
    },
    [cloudEnabled]
  );

  useEffect(() => {
    let cancelled = false;

    const hydrate = async () => {
      await Promise.resolve();
      if (cancelled) return;

      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = sanitizeHouseholdState(JSON.parse(raw));
          if (parsed && !cancelled) {
            setState(parsed);
          }
        }
        const savedHash = window.localStorage.getItem(PIN_HASH_KEY);
        if (savedHash && !cancelled) setPinHash(savedHash);
        const unlocked = window.sessionStorage.getItem(PARENT_UNLOCK_KEY) === "1";
        if (!cancelled) setParentUnlocked(unlocked);
      } catch {
        // Fallback auf Seed-Daten
      } finally {
        if (!cancelled) setHydrated(true);
      }
    };

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hydrated || !cloudEnabled) return;
    let active = true;

    const runInitialSync = async () => {
      queueMicrotask(() => {
        if (active) setSyncStatus("syncing");
      });

      try {
        const remote = await fetchHouseholdFromSupabase();
        if (!active || !remote) return;
        const cleaned = sanitizeHouseholdState(remote) ?? remote;
        setState(cleaned);
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cleaned));
        setSyncError("");
        setSyncStatus("live");
      } catch (err) {
        if (!active) return;
        setSyncError(err instanceof Error ? err.message : "Sync fehlgeschlagen");
        setSyncStatus("error");
      }
    };

    void runInitialSync();

    const unsubscribe = subscribeHouseholdChanges(() => {
      if (active) {
        void reloadFromCloud();
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [hydrated, cloudEnabled, reloadFromCloud]);

  const activeUser = useMemo(
    () => state.members.find((m) => m.id === activeUserId) ?? state.members[0],
    [state.members, activeUserId]
  );

  const isParent = activeUser?.role === "parent" && parentUnlocked;

  function selectMember(memberId: string) {
    const target = state.members.find((m) => m.id === memberId);
    if (!target) return;

    if (target.role === "child" || parentUnlocked) {
      setActiveUserId(memberId);
      return;
    }

    setPendingUserId(memberId);
    setPinInput("");
    setPinError("");
    setPinModalMode(pinHash ? "unlock" : "setup");
  }

  async function handlePinSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = pinInput.trim();
    if (!/^\d{4}$/.test(cleaned)) {
      setPinError("Bitte genau 4 Ziffern eingeben.");
      return;
    }

    const digest = await hashPin(cleaned);

    if (pinModalMode === "setup") {
      window.localStorage.setItem(PIN_HASH_KEY, digest);
      window.sessionStorage.setItem(PARENT_UNLOCK_KEY, "1");
      setPinHash(digest);
      setParentUnlocked(true);
      if (pendingUserId) setActiveUserId(pendingUserId);
      setPinModalMode(null);
      setPinInput("");
      setPinError("");
      return;
    }

    if (digest !== pinHash) {
      setPinError("Falscher PIN.");
      return;
    }

    window.sessionStorage.setItem(PARENT_UNLOCK_KEY, "1");
    setParentUnlocked(true);
    if (pendingUserId) setActiveUserId(pendingUserId);
    setPinModalMode(null);
    setPinInput("");
    setPinError("");
  }

  function lockParentMode() {
    window.sessionStorage.removeItem(PARENT_UNLOCK_KEY);
    setParentUnlocked(false);
    setActiveUserId("mia");
  }

  const visibleTasks = useMemo(() => {
    return state.tasks.filter((t) =>
      filterCadence === "all" ? true : t.cadence === filterCadence
    );
  }, [state.tasks, filterCadence]);

  function markCompleted(taskId: string) {
    const now = new Date().toISOString();
    void commitState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              status: "pending_approval",
              completedById: activeUser.id,
              updatedAt: now,
            }
          : t
      ),
    }));
  }

  function approveTask(taskId: string) {
    if (!isParent) return;
    const now = new Date().toISOString();
    void commitState((prev) => {
      const task = prev.tasks.find((t) => t.id === taskId);
      if (!task || task.status === "approved") return prev;

      const beneficiaryId =
        task.completedById ??
        (task.assigneeId !== "any" ? task.assigneeId : "mia");

      const updatedMembers = prev.members.map((m) => {
        if (m.id !== beneficiaryId) return m;
        const addMin =
          task.rewardType === "screen_time_min" || task.rewardType === "both"
            ? task.screenTimeMin
            : 0;
        const addEur =
          task.rewardType === "money_eur" || task.rewardType === "both"
            ? task.moneyEur
            : 0;
        return {
          ...m,
          screenTimeBalanceMin: m.screenTimeBalanceMin + addMin,
          moneyBalanceEur: Number((m.moneyBalanceEur + addEur).toFixed(2)),
          streakDays: m.role === "child" ? m.streakDays + 1 : m.streakDays,
        };
      });

      const updatedTasks = prev.tasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              status: "approved" as const,
              approvedById: activeUser.id,
              updatedAt: now,
            }
          : t
      );

      return { ...prev, members: updatedMembers, tasks: updatedTasks };
    });
  }

  function reopenTask(taskId: string) {
    if (!isParent) return;
    const now = new Date().toISOString();
    void commitState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              status: "open",
              completedById: undefined,
              approvedById: undefined,
              updatedAt: now,
            }
          : t
      ),
    }));
  }

  function createTask(e: React.FormEvent) {
    e.preventDefault();
    if (!isParent || !title.trim()) return;

    const newTask: ChoreTask = {
      id: `t-${Date.now()}`,
      title: title.trim(),
      description: description.trim(),
      cadence,
      assigneeId,
      rewardType,
      screenTimeMin: Number.isFinite(screenTimeMin) ? Math.max(0, screenTimeMin) : 0,
      moneyEur: Number.isFinite(moneyEur) ? Math.max(0, moneyEur) : 0,
      status: "open",
      updatedAt: new Date().toISOString(),
    };

    void commitState((prev) => ({
      ...prev,
      tasks: [newTask, ...prev.tasks],
    }));

    setTitle("");
    setDescription("");
  }

  function requestScreenTime(minutes: number) {
    const child = state.members.find((m) => m.role === "child");
    if (!child || child.screenTimeBalanceMin < minutes) return;

    void commitState((prev) => ({
      ...prev,
      members: prev.members.map((m) =>
        m.id === child.id
          ? { ...m, screenTimeBalanceMin: m.screenTimeBalanceMin - minutes }
          : m
      ),
      redemptions: [
        {
          id: `r-${Date.now()}`,
          memberId: child.id,
          label: `${minutes} Min. Handy-Spielzeit`,
          type: "screen_time_min",
          amount: minutes,
          status: "requested",
          createdAt: new Date().toISOString(),
        },
        ...prev.redemptions,
      ],
    }));
  }

  function fulfillRedemption(id: string) {
    if (!isParent) return;
    void commitState((prev) => ({
      ...prev,
      redemptions: prev.redemptions.map((r) =>
        r.id === id ? { ...r, status: "fulfilled" } : r
      ),
    }));
  }

  function resetDemo() {
    if (!isParent) return;
    void commitState(() => INITIAL_HOUSEHOLD_STATE);
  }

  const childMember = state.members.find((m) => m.role === "child");

  return (
    <main className="mx-auto max-w-4xl px-4 py-6 space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight">Familien-Haushalt</h1>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                syncStatus === "live"
                  ? "bg-emerald-500/20 text-emerald-300"
                  : syncStatus === "syncing"
                  ? "bg-amber-400/20 text-amber-200"
                  : syncStatus === "error"
                  ? "bg-rose-500/20 text-rose-300"
                  : "bg-slate-800 text-slate-300"
              }`}
            >
              {syncStatus === "live"
                ? "Cloud Live"
                : syncStatus === "syncing"
                ? "Synchronisiert..."
                : syncStatus === "error"
                ? "Sync-Fehler"
                : "Nur lokal"}
            </span>
          </div>
          <p className="text-sm text-slate-400">
            Wochen- &amp; Monatsplan, Aufgaben-Freigabe und Bonus-Konto
          </p>
          {syncError && <p className="text-xs text-rose-400">{syncError}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {state.members.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => selectMember(m.id)}
              className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
                activeUser.id === m.id
                  ? "bg-emerald-500 text-slate-950"
                  : "bg-slate-900 text-slate-300 hover:bg-slate-800"
              }`}
            >
              {m.avatar} {m.name}
              {m.role === "parent" && !parentUnlocked ? " 🔒" : ""}
            </button>
          ))}
          {parentUnlocked && (
            <button
              type="button"
              onClick={lockParentMode}
              className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800"
            >
              Eltern sperren
            </button>
          )}
        </div>
      </header>

      <section className="grid gap-4 sm:grid-cols-3">
        {state.members.map((m) => (
          <div
            key={m.id}
            className="rounded-xl border border-slate-800 bg-slate-900/70 p-4"
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold">
                {m.avatar} {m.name}
              </span>
              <span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
                {m.role === "parent" ? "Eltern" : "Kind"}
              </span>
            </div>
            {m.role === "child" ? (
              <div className="mt-3 space-y-1 text-sm">
                <p className="font-medium text-emerald-400">
                  Spielzeit-Konto: {m.screenTimeBalanceMin} Min.
                </p>
                <p className="font-medium text-amber-300">
                  Bonus-Geld: {m.moneyBalanceEur.toFixed(2)} €
                </p>
                <p className="text-slate-400">Streak: {m.streakDays} Tage</p>
              </div>
            ) : (
              <p className="mt-3 text-xs text-slate-400">
                Kann Aufgaben freigeben, neue To-Dos anlegen und Einlösungen bestätigen.
              </p>
            )}
          </div>
        ))}
      </section>

      {childMember && (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/50 p-4">
          <div className="text-sm">
            <span className="font-semibold">Bonus-Bildschirmzeit einlösen:</span>{" "}
            <span className="text-slate-400">
              Verfügbar für {childMember.name}: {childMember.screenTimeBalanceMin} Min.
            </span>
          </div>
          <div className="flex gap-2">
            {[15, 30].map((mins) => (
              <button
                key={mins}
                type="button"
                disabled={childMember.screenTimeBalanceMin < mins}
                onClick={() => requestScreenTime(mins)}
                className="rounded-lg bg-slate-800 px-3 py-1.5 text-sm font-medium text-emerald-300 hover:bg-slate-700 disabled:opacity-40"
              >
                -{mins} Min. anfordern
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Aufgabenplan</h2>
          <div className="flex flex-wrap gap-1.5">
            {(["all", "daily", "weekly", "monthly", "once"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilterCadence(tab)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                  filterCadence === tab
                    ? "bg-slate-100 text-slate-950"
                    : "bg-slate-900 text-slate-400 hover:text-slate-200"
                }`}
              >
                {tab === "all" ? "Alle" : cadenceLabel(tab)}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2.5">
          {visibleTasks.map((task) => {
            const assigneeName =
              task.assigneeId === "any"
                ? "Jeder (schnell zuerst)"
                : state.members.find((m) => m.id === task.assigneeId)?.name ??
                  task.assigneeId;

            return (
              <div
                key={task.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4 sm:flex-row sm:items-center"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{task.title}</span>
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
                      {cadenceLabel(task.cadence)}
                    </span>
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-emerald-300">
                      {formatReward(task)}
                    </span>
                  </div>
                  {task.description && (
                    <p className="text-sm text-slate-400">{task.description}</p>
                  )}
                  <p className="text-xs text-slate-500">
                    Zuständig: {assigneeName} · Status:{" "}
                    {task.status === "open"
                      ? "Offen"
                      : task.status === "pending_approval"
                      ? "Wartet auf Eltern-Freigabe"
                      : "Freigegeben & gutgeschrieben"}
                  </p>
                </div>

                <div className="flex shrink-0 flex-wrap gap-2">
                  {task.status === "open" && (
                    <button
                      type="button"
                      onClick={() => markCompleted(task.id)}
                      className="rounded-lg bg-emerald-500 px-3 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
                    >
                      Erledigt melden
                    </button>
                  )}
                  {task.status === "pending_approval" && isParent && (
                    <button
                      type="button"
                      onClick={() => approveTask(task.id)}
                      className="rounded-lg bg-amber-400 px-3 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-300"
                    >
                      Freigeben &amp; gutschreiben
                    </button>
                  )}
                  {task.status !== "open" && isParent && (
                    <button
                      type="button"
                      onClick={() => reopenTask(task.id)}
                      className="rounded-lg bg-slate-800 px-3 py-2 text-sm text-slate-300 hover:bg-slate-700"
                    >
                      Neu öffnen
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="space-y-2.5">
        <h2 className="text-lg font-semibold">Einlösungen &amp; Wünsche</h2>
        {state.redemptions.length === 0 ? (
          <p className="text-sm text-slate-500">Noch keine Einlösungen.</p>
        ) : (
          <div className="space-y-2">
            {state.redemptions.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-3 text-sm"
              >
                <div>
                  <span className="font-medium">{r.label}</span>{" "}
                  <span className="text-xs text-slate-400">
                    ({r.status === "requested" ? "Offen" : "Erledigt"})
                  </span>
                </div>
                {r.status === "requested" && isParent && (
                  <button
                    type="button"
                    onClick={() => fulfillRedemption(r.id)}
                    className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950"
                  >
                    Bestätigen
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {isParent && (
        <form
          onSubmit={createTask}
          className="space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-4"
        >
          <h2 className="text-lg font-semibold">Neue Haushaltsaufgabe anlegen</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="text"
              required
              placeholder="Titel (z. B. Flur saugen)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
            />
            <input
              type="text"
              placeholder="Kurze Beschreibung (optional)"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
            />
            <select
              value={cadence}
              onChange={(e) => setCadence(e.target.value as Cadence)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
            >
              <option value="daily">Täglich</option>
              <option value="weekly">Wöchentlich</option>
              <option value="monthly">Monatlich</option>
              <option value="once">Einmalig</option>
            </select>
            <select
              value={assigneeId}
              onChange={(e) => setAssigneeId(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
            >
              <option value="mia">Mia</option>
              <option value="any">Jeder (frei wählbar)</option>
              <option value="tom">Tom</option>
              <option value="romina">Romina</option>
            </select>
            <select
              value={rewardType}
              onChange={(e) => setRewardType(e.target.value as RewardType)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
            >
              <option value="screen_time_min">Bonus-Spielzeit (Min.)</option>
              <option value="money_eur">Geldbetrag (€)</option>
              <option value="both">Spielzeit + Geld</option>
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                min={0}
                step={5}
                value={screenTimeMin}
                onChange={(e) => setScreenTimeMin(Number(e.target.value))}
                placeholder="Minuten"
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
              />
              <input
                type="number"
                min={0}
                step={0.5}
                value={moneyEur}
                onChange={(e) => setMoneyEur(Number(e.target.value))}
                placeholder="Euro"
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <button
            type="submit"
            className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
          >
            Aufgabe speichern
          </button>
        </form>
      )}

      {isParent && (
        <footer className="flex justify-end pt-2">
          <button
            type="button"
            onClick={resetDemo}
            className="text-xs text-slate-500 underline hover:text-slate-300"
          >
            Demo-Daten zurücksetzen
          </button>
        </footer>
      )}

      {pinModalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4">
          <form
            onSubmit={handlePinSubmit}
            className="w-full max-w-sm space-y-4 rounded-xl border border-slate-700 bg-slate-900 p-5"
          >
            <h2 className="text-lg font-semibold">
              {pinModalMode === "setup"
                ? "Eltern-PIN festlegen (4 Ziffern)"
                : "Eltern-Bereich entsperren"}
            </h2>
            <p className="text-xs text-slate-400">
              {pinModalMode === "setup"
                ? "Schützt Freigaben, Gutschriften und neue Aufgaben vor versehentlichem Klick."
                : "4-stelligen Eltern-PIN eingeben."}
            </p>
            <input
              type="password"
              inputMode="numeric"
              maxLength={4}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ""))}
              placeholder="••••"
              autoFocus
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-center text-lg tracking-widest"
            />
            {pinError && <p className="text-xs text-rose-400">{pinError}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPinModalMode(null)}
                className="rounded-lg bg-slate-800 px-3 py-2 text-sm text-slate-300"
              >
                Abbrechen
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950"
              >
                Bestätigen
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}