import type { PantryItem, ShoppingAisleKey, ShoppingItem } from "@/types/shopping";

export interface ShoppingSuggestion {
  key: string;
  name: string;
  unit: string;
  category: ShoppingAisleKey;
  source: "pantry" | "history";
  score: number;
}

export function buildShoppingSuggestions(
  pantryItems: PantryItem[],
  shoppingItems: ShoppingItem[],
  query: string,
  limit = 6
): ShoppingSuggestion[] {
  const q = query.trim().toLowerCase();
  const byName = new Map<string, ShoppingSuggestion>();

  for (const pantry of pantryItems) {
    const cleanName = pantry.name.trim();
    if (!cleanName) continue;
    const norm = cleanName.toLowerCase();
    byName.set(norm, {
      key: `pantry-${pantry.id}`,
      name: cleanName,
      unit: pantry.defaultUnit.trim() || "Stk",
      category: pantry.category,
      source: "pantry",
      score: pantry.isStaple ? 100 : 80,
    });
  }

  const historyStats = new Map<
    string,
    { count: number; latestTs: number; item: ShoppingItem }
  >();
  for (const item of shoppingItems) {
    const cleanName = item.name.trim();
    if (!cleanName) continue;
    const norm = cleanName.toLowerCase();
    const ts = Date.parse(item.updatedAt) || 0;
    const prev = historyStats.get(norm);
    if (!prev) {
      historyStats.set(norm, { count: 1, latestTs: ts, item });
    } else {
      prev.count += 1;
      if (ts >= prev.latestTs) {
        prev.latestTs = ts;
        prev.item = item;
      }
    }
  }

  for (const [norm, stat] of historyStats.entries()) {
    const existing = byName.get(norm);
    if (existing) {
      existing.score += Math.min(25, stat.count * 5);
      continue;
    }
    byName.set(norm, {
      key: `history-${stat.item.id}`,
      name: stat.item.name.trim(),
      unit: stat.item.unit.trim() || "Stk",
      category: stat.item.category,
      source: "history",
      score: 40 + Math.min(30, stat.count * 6),
    });
  }

  const candidates = Array.from(byName.values()).filter((entry) => {
    if (!q) return false;
    return entry.name.toLowerCase().includes(q);
  });

  candidates.sort((a, b) => {
    if (!q) return b.score - a.score;
    const aStarts = a.name.toLowerCase().startsWith(q) ? 1 : 0;
    const bStarts = b.name.toLowerCase().startsWith(q) ? 1 : 0;
    if (aStarts !== bStarts) return bStarts - aStarts;
    if (b.score !== a.score) return b.score - a.score;
    return a.name.localeCompare(b.name, "de");
  });

  return candidates.slice(0, limit);
}