import { Cadence, ChoreTask, HouseholdState } from "@/types/household";

export function formatReward(task: ChoreTask): string {
  const parts: string[] = [];
  if (task.rewardType === "screen_time_min" || task.rewardType === "both") {
    if (task.screenTimeMin > 0) parts.push(`+${task.screenTimeMin} Min. Spielzeit`);
  }
  if (task.rewardType === "money_eur" || task.rewardType === "both") {
    if (task.moneyEur > 0) parts.push(`+${task.moneyEur.toFixed(2)} €`);
  }
  return parts.length > 0 ? parts.join(" · ") : "Pflicht ohne Bonus";
}

export function cadenceLabel(cadence: Cadence): string {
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

export function sanitizeHouseholdState(raw: unknown): HouseholdState | null {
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