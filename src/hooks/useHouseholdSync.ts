"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { INITIAL_HOUSEHOLD_STATE } from "@/data/seed";
import {
  fetchHouseholdFromSupabase,
  subscribeHouseholdChanges,
  upsertHouseholdToSupabase,
} from "@/lib/householdDb";
import { sanitizeHouseholdState } from "@/lib/householdFormat";
import { HouseholdState } from "@/types/household";

const STORAGE_KEY = "familien_haushalt_v2";

export type SyncStatus = "local" | "syncing" | "live" | "error";

export function useHouseholdSync(cloudEnabled: boolean) {
  const [state, setState] = useState<HouseholdState>(INITIAL_HOUSEHOLD_STATE);
  const [hydrated, setHydrated] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("local");
  const [syncError, setSyncError] = useState("");
  const syncInFlightRef = useRef(false);

  // Lokalen Cache beim Start einlesen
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

  // Initialer Cloud-Fetch + Realtime erst nach Auth
  useEffect(() => {
    if (!hydrated) return;

    if (!cloudEnabled) {
      queueMicrotask(() => {
        setSyncStatus("local");
        setSyncError("");
      });
      return;
    }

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

  return {
    state,
    hydrated,
    syncStatus,
    syncError,
    commitState,
    reloadFromCloud,
  };
}