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
  const [dismissedForKey, setDismissedForKey] = useState<string | null>(null);
  const internalKeyRef = useRef<string | null>(null);
  const celebrationKeyRef = resetKeyRef ?? internalKeyRef;

  const todayKey = getBerlinTodayKey();
  const storageKey = `household:mia-daily-celebrated:${todayKey}`;

  const isEligible =
    mounted &&
    allDailyDone &&
    (isChildAccount || activeUserId === childId);

  const alreadyStored =
    typeof window !== "undefined" &&
    Boolean(window.localStorage.getItem(storageKey));

  const shouldShowCelebration =
    isEligible && !alreadyStored && dismissedForKey !== storageKey;

  useEffect(() => {
    if (!isEligible || typeof window === "undefined") return;
    if (celebrationKeyRef.current === storageKey) return;
    if (window.localStorage.getItem(storageKey)) {
      celebrationKeyRef.current = storageKey;
      return;
    }

    celebrationKeyRef.current = storageKey;
    window.localStorage.setItem(storageKey, "1");

    if ("Notification" in window && Notification.permission === "granted") {
      try {
        new Notification(`Glückwunsch, ${childName}!`, {
          body: `Toll gemacht – alle ${completedCount} täglichen Aufgaben für heute sind erledigt.`,
        });
      } catch {
        // Fallback bleibt das Modal
      }
    }
  }, [
    isEligible,
    storageKey,
    childName,
    completedCount,
    celebrationKeyRef,
  ]);

  const closeCelebration = () => setDismissedForKey(storageKey);

  return { showCelebration: shouldShowCelebration, closeCelebration };
}