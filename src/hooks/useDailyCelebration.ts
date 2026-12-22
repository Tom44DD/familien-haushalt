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

  const todayKey = getBerlinTodayKey();
  const storageKey = `household:mia-daily-celebrated:${todayKey}`;

  const isEligible =
    mounted &&
    allDailyDone &&
    (isChildAccount || activeUserId === childId);

  useEffect(() => {
    if (!isEligible || typeof window === "undefined") return;

    const alreadyCelebrated =
      celebrationKeyRef.current === storageKey ||
      Boolean(window.localStorage.getItem(storageKey));

    if (alreadyCelebrated) {
      celebrationKeyRef.current = storageKey;
      return;
    }

    celebrationKeyRef.current = storageKey;

    const timer = window.setTimeout(() => {
      setCelebrationState((prev) =>
        prev.key === storageKey ? prev : { key: storageKey, open: true }
      );
    }, 0);

    if ("Notification" in window && Notification.permission === "granted") {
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
    if (typeof window !== "undefined") {
      window.localStorage.setItem(storageKey, "1");
    }
    celebrationKeyRef.current = storageKey;
    setCelebrationState({ key: storageKey, open: false });
  };

  const showCelebration =
    isEligible &&
    celebrationState.key === storageKey &&
    celebrationState.open;

  return { showCelebration, closeCelebration };
}