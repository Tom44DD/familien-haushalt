"use client";

import { useEffect, useRef, useState } from "react";
import type { CelebrationVariant } from "@/components/CelebrationModal";

export type StreakGoalProgress = {
  id: string;
  title: string;
  currentDays: number;
  targetDays: number;
  milestones?: number[];
  claimedMilestones?: number[];
  completed?: boolean;
  rewardText?: string;
};

export type StreakCelebrationState = {
  variant: Exclude<CelebrationVariant, "daily">;
  streakTitle: string;
  streakCount: number;
  targetDays: number;
  rewardText?: string;
};

function readCelebratedKeys(memberId: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(`celebrated-streaks:${memberId}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as string[];
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function writeCelebratedKeys(memberId: string, keys: Set<string>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `celebrated-streaks:${memberId}`,
      JSON.stringify(Array.from(keys).slice(-200))
    );
  } catch {
    // Storage optional
  }
}

export function useStreakCelebration(params: {
  memberId: string;
  goals: StreakGoalProgress[];
  blockedByDailyModal?: boolean;
}) {
  const { memberId, goals, blockedByDailyModal = false } = params;
  const seenKeysRef = useRef<Set<string>>(new Set());
  const queueRef = useRef<StreakCelebrationState[]>([]);
  const [activeCelebration, setActiveCelebration] =
    useState<StreakCelebrationState | null>(null);

  useEffect(() => {
    seenKeysRef.current = readCelebratedKeys(memberId);
    queueRef.current = [];
    setActiveCelebration(null);
  }, [memberId]);

  useEffect(() => {
    let added = false;

    for (const goal of goals) {
      const milestones = Array.from(
        new Set([...(goal.milestones ?? []), ...(goal.claimedMilestones ?? [])])
      ).sort((a, b) => a - b);

      for (const milestone of milestones) {
        if (goal.currentDays >= milestone && milestone < goal.targetDays) {
          const eventKey = `${goal.id}:milestone:${milestone}`;
          if (!seenKeysRef.current.has(eventKey)) {
            seenKeysRef.current.add(eventKey);
            added = true;
            queueRef.current.push({
              variant: "streak_milestone",
              streakTitle: goal.title,
              streakCount: goal.currentDays,
              targetDays: goal.targetDays,
              rewardText: goal.rewardText,
            });
          }
        }
      }

      if (goal.completed || goal.currentDays >= goal.targetDays) {
        const eventKey = `${goal.id}:completed:${goal.targetDays}`;
        if (!seenKeysRef.current.has(eventKey)) {
          seenKeysRef.current.add(eventKey);
          added = true;
          queueRef.current.push({
            variant: "streak_completed",
            streakTitle: goal.title,
            streakCount: goal.targetDays,
            targetDays: goal.targetDays,
            rewardText: goal.rewardText,
          });
        }
      }
    }

    if (added) {
      writeCelebratedKeys(memberId, seenKeysRef.current);
    }
  }, [goals, memberId]);

  useEffect(() => {
    if (!activeCelebration && !blockedByDailyModal && queueRef.current.length > 0) {
      setActiveCelebration(queueRef.current.shift() ?? null);
    }
  }, [activeCelebration, blockedByDailyModal, goals]);

  const closeCelebration = () => {
    setActiveCelebration(null);
  };

  return { activeCelebration, closeCelebration };
}