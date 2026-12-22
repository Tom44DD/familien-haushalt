"use client";

import { useEffect, useRef, useState } from "react";
import { getBerlinTodayKey } from "@/lib/streakPause";

interface UseDailyCelebrationParams {
  mounted: boolean;
  allDailyDone: boolean;
  isChildAccount: boolean;
  activeUserId: string;
  childId: string;
  childName: string;
  completedCount: number;
  resetKeyRef?: React.MutableRefObject<string | null>;
}

export function useDailyCelebration({
  mounted,
  allDailyDone,
  isChildAccount,
  activeUserId,
  childId,
  childName,
  completedCount,
  resetKeyRef,
}: UseDailyCelebrationParams) {
  const [celebrationState, setCelebrationState] = useState<{
    key: string | null;
    open: boolean;
  }>({ key: null, open: false });

  const internalKeyRef = useRef<string | null>(null);
  const celebrationKeyRef = resetKeyRef ?? internalKeyRef;
  const dismissedKeysRef = useRef<Set<string>>(new Set());
  const prevEligibleRef = useRef(false);

  const todayKey = getBerlinTodayKey();
  const storageKey = `household:mia-daily-celebrated:${todayKey}`;

  const isEligible =
    mounted &&
    allDailyDone &&
    (isChildAccount || activeUserId === childId);

  useEffect(() => {
    const wasEligible = prevEligibleRef.current;
    prevEligibleRef.current = isEligible;

    if (!isEligible || typeof window === "undefined") return;

    // Erneuter Übergang von false -> true erlaubt erneutes Anzeigen in der Session
    if (!wasEligible) {
      dismissedKeysRef.current.delete(storageKey);
    }

    if (dismissedKeysRef.current.has(storageKey)) {
      return;
    }

    let storedDone = false;
    try {
      storedDone = window.localStorage.getItem(storageKey) === "1";
    } catch {
      storedDone = false;
    }

    if (storedDone && celebrationKeyRef.current !== storageKey && !wasEligible) {
      return;
    }

    celebrationKeyRef.current = storageKey;

    const timer = window.setTimeout(() => {
      setCelebrationState((prev) =>
        prev.key === storageKey && prev.open
          ? prev
          : { key: storageKey, open: true }
      );
    }, 0);

    if (
      !storedDone &&
      "Notification" in window &&
      Notification.permission === "granted"
    ) {
      try {
        new Notification(`Glückwunsch, ${childName}!`, {
          body: `Toll gemacht – alle ${completedCount} täglichen Aufgaben für heute sind erledigt.`,
        });
      } catch {
        // Fallback bleibt das Modal
      }
    }

    return () => window.clearTimeout(timer);
  }, [
    isEligible,
    storageKey,
    childName,
    completedCount,
    celebrationKeyRef,
  ]);

  const closeCelebration = () => {
    dismissedKeysRef.current.add(storageKey);
    celebrationKeyRef.current = storageKey;
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(storageKey, "1");
      } catch {
        // Storage-Fehler ignorieren
      }
    }
    setCelebrationState({ key: storageKey, open: false });
  };

  const showCelebration =
    isEligible &&
    !dismissedKeysRef.current.has(storageKey) &&
    celebrationState.key === storageKey &&
    celebrationState.open;

  return { showCelebration, closeCelebration };
}