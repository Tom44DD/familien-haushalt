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
  resetSignal?: number;
}

export function useDailyCelebration({
  mounted,
  allDailyDone,
  isChildAccount,
  activeUserId,
  childId,
  childName,
  completedCount,
  resetSignal = 0,
}: UseDailyCelebrationParams) {
  const [celebrationState, setCelebrationState] = useState<{
    key: string | null;
    open: boolean;
  }>({ key: null, open: false });

  const [dismissedKeys, setDismissedKeys] = useState<string[]>([]);
  const [acknowledgedKeys, setAcknowledgedKeys] = useState<string[]>([]);
  const prevEligibleRef = useRef(false);
  const prevResetSignalRef = useRef(resetSignal);
  const notifiedKeyRef = useRef<string | null>(null);

  const todayKey = getBerlinTodayKey();
  const storageKey = `household:mia-daily-celebrated:${todayKey}`;

  const isEligible =
    mounted &&
    allDailyDone &&
    (isChildAccount || activeUserId === childId);

  useEffect(() => {
    const wasEligible = prevEligibleRef.current;
    prevEligibleRef.current = isEligible;

    const resetTriggered = prevResetSignalRef.current !== resetSignal;
    prevResetSignalRef.current = resetSignal;

    if (resetTriggered) {
      queueMicrotask(() => {
        setCelebrationState({ key: null, open: false });
        setDismissedKeys([]);
        setAcknowledgedKeys([]);
        notifiedKeyRef.current = null;
      });
    }

    if (!isEligible || typeof window === "undefined") return;

    let storedDone = false;
    try {
      storedDone = window.localStorage.getItem(storageKey) === "1";
    } catch {
      storedDone = false;
    }

    const isDismissedInState = dismissedKeys.includes(storageKey);

    if (!wasEligible && isDismissedInState) {
      queueMicrotask(() => {
        setDismissedKeys((prev) => prev.filter((key) => key !== storageKey));
      });
      return;
    }

    if (isDismissedInState) {
      return;
    }

    if (
      storedDone &&
      !acknowledgedKeys.includes(storageKey) &&
      !wasEligible
    ) {
      return;
    }

    const timer = window.setTimeout(() => {
      setCelebrationState((prev) =>
        prev.key === storageKey && prev.open
          ? prev
          : { key: storageKey, open: true }
      );
    }, 0);

    if (
      !storedDone &&
      notifiedKeyRef.current !== storageKey &&
      "Notification" in window &&
      Notification.permission === "granted"
    ) {
      notifiedKeyRef.current = storageKey;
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
    dismissedKeys,
    acknowledgedKeys,
    resetSignal,
  ]);

  const closeCelebration = () => {
    setDismissedKeys((prev) =>
      prev.includes(storageKey) ? prev : [...prev, storageKey]
    );
    setAcknowledgedKeys((prev) =>
      prev.includes(storageKey) ? prev : [...prev, storageKey]
    );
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
    !dismissedKeys.includes(storageKey) &&
    celebrationState.key === storageKey &&
    celebrationState.open;

  return { showCelebration, closeCelebration };
}