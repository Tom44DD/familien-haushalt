import { CHORE_TEMPLATES, type ChoreTemplate } from "@/data/choreTemplates";
import type { RewardCatalogItem } from "@/data/rewardCatalog";
import { Cadence, ChoreTask, HouseholdState, WishGoal } from "@/types/household";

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

function normalizeTemplateArea(value: unknown): ChoreTemplate["area"] {
  if (typeof value === "string") {
    const match = CHORE_TEMPLATES.find((t) => t.area === value);
    if (match) return match.area;
  }
  return CHORE_TEMPLATES[0]?.area ?? "Zimmer";
}

function sanitizeStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== "string") continue;
    const trimmed = entry.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

function sanitizeCustomTemplates(raw: unknown): ChoreTemplate[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === "object"))
    .map((t, idx): ChoreTemplate => {
      const rewardType: ChoreTemplate["rewardType"] =
        t.rewardType === "money_eur" || t.rewardType === "both"
          ? t.rewardType
          : "screen_time_min";
      const cadence: ChoreTemplate["cadence"] =
        t.cadence === "once" || t.cadence === "daily" || t.cadence === "monthly"
          ? t.cadence
          : "weekly";
      const min = Number(t.screenTimeMin);
      const eur = Number(t.moneyEur);

      return {
        id: typeof t.id === "string" && t.id.trim() ? t.id : `tpl-custom-${idx}`,
        title: typeof t.title === "string" ? t.title.trim() : "",
        description: typeof t.description === "string" ? t.description.trim() : "",
        area: normalizeTemplateArea(t.area),
        cadence,
        assigneeId:
          typeof t.assigneeId === "string" && t.assigneeId.trim()
            ? t.assigneeId
            : "any",
        rewardType,
        screenTimeMin: Number.isFinite(min) ? Math.max(0, Math.round(min)) : 0,
        moneyEur: Number.isFinite(eur) ? Math.max(0, Number(eur.toFixed(2))) : 0,
      };
    })
    .filter((t) => t.title.length > 0);
}

export function sanitizeCustomRewardCatalog(raw: unknown): RewardCatalogItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item, idx): RewardCatalogItem => {
      const type: RewardCatalogItem["type"] =
        item.type === "money_eur" ? "money_eur" : "screen_time_min";
      const rawAmount = Number(item.amount);
      const amount = Number.isFinite(rawAmount)
        ? type === "money_eur"
          ? Math.max(0.5, Number(rawAmount.toFixed(2)))
          : Math.max(1, Math.round(rawAmount))
        : type === "money_eur"
          ? 5
          : 30;
      const label =
        typeof item.label === "string" && item.label.trim()
          ? item.label.trim()
          : typeof item.title === "string"
            ? item.title.trim()
            : "";
      const description =
        typeof item.description === "string" ? item.description.trim() : "";

      return {
        id: typeof item.id === "string" && item.id.trim() ? item.id : `rw-custom-${idx}`,
        label,
        description,
        type,
        amount,
      };
    })
    .filter((item) => item.label.length > 0);
}

function sanitizeImageUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("data:image/")
  ) {
    return trimmed;
  }
  return undefined;
}

export function sanitizeWishGoal(raw: unknown, fallbackId = "goal-default"): WishGoal | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const title = typeof obj.title === "string" ? obj.title.trim() : "";
  const targetAmount = Number(obj.targetAmount ?? obj.target_amount);
  if (!title || !Number.isFinite(targetAmount) || targetAmount <= 0) return null;

  const type: WishGoal["type"] =
    obj.type === "screen_time_min" ? "screen_time_min" : "money_eur";
  const imageUrl = sanitizeImageUrl(obj.imageUrl ?? obj.image_url);

  return {
    id: typeof obj.id === "string" && obj.id.trim() ? obj.id : fallbackId,
    title,
    description: typeof obj.description === "string" ? obj.description.trim() : "",
    ...(imageUrl ? { imageUrl } : {}),
    type,
    targetAmount:
      type === "money_eur"
        ? Number(targetAmount.toFixed(2))
        : Math.max(1, Math.round(targetAmount)),
    active: obj.active !== false,
    updatedAt:
      typeof (obj.updatedAt ?? obj.updated_at) === "string"
        ? String(obj.updatedAt ?? obj.updated_at)
        : new Date().toISOString(),
  };
}

export function sanitizeWishGoals(
  rawList: unknown,
  legacySingle?: unknown
): WishGoal[] {
  const list: WishGoal[] = [];
  if (Array.isArray(rawList)) {
    rawList.forEach((item, idx) => {
      const parsed = sanitizeWishGoal(item, `goal-${idx}`);
      if (parsed) list.push(parsed);
    });
  }
  if (list.length === 0 && legacySingle) {
    const legacy = sanitizeWishGoal(legacySingle, "goal-default");
    if (legacy) list.push({ ...legacy, active: true });
  }
  if (list.length > 0 && !list.some((g) => g.active)) {
    list[0] = { ...list[0], active: true };
  }
  return list;
}

export function sanitizeHouseholdState(raw: unknown): HouseholdState | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as Partial<HouseholdState> & Record<string, unknown>;
  if (!Array.isArray(candidate.members) || !Array.isArray(candidate.tasks)) {
    return null;
  }

  const wishGoals = sanitizeWishGoals(candidate.wishGoals, candidate.wishGoal);

  return {
    members: candidate.members.map((m) =>
      m.id === "mia" && typeof m.name === "string" && m.name.startsWith("Mia")
        ? { ...m, name: "Mia" }
        : m
    ),
    tasks: candidate.tasks,
    redemptions: Array.isArray(candidate.redemptions) ? candidate.redemptions : [],
    activityLog: Array.isArray(candidate.activityLog) ? candidate.activityLog : [],
    customTemplates: sanitizeCustomTemplates(candidate.customTemplates),
    customRewardCatalog: sanitizeCustomRewardCatalog(candidate.customRewardCatalog),
    hiddenDefaultRewardIds: sanitizeStringArray(
      candidate.hiddenDefaultRewardIds ?? candidate.hidden_default_reward_ids
    ),
    wishGoals,
    wishGoal: wishGoals.find((g) => g.active) ?? wishGoals[0] ?? null,
  };
}