"use client";

import React from "react";
import type { MealPlanEntry, MealSlot, Recipe } from "@/types/shopping";

const SLOT_LABELS: Record<MealSlot, string> = {
  breakfast: "Frühstück",
  lunch: "Mittagessen",
  dinner: "Abendessen",
  snack: "Snack",
};

interface PlannedMealsListProps {
  entries: MealPlanEntry[];
  recipeById: Map<string, Recipe>;
}

export function PlannedMealsList({
  entries,
  recipeById,
}: PlannedMealsListProps) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-medium text-slate-200">
        Geplante Mahlzeiten ({entries.length})
      </h3>
      {entries.length === 0 ? (
        <p className="text-xs text-slate-400">
          Noch keine Mahlzeiten eingeplant.
        </p>
      ) : (
        <ul className="divide-y divide-slate-800 rounded-xl border border-slate-700/80 bg-slate-950/60">
          {entries.map((entry) => {
            const recipe = entry.recipeId
              ? recipeById.get(entry.recipeId)
              : null;
            return (
              <li
                key={entry.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-sm"
              >
                <div>
                  <span className="font-medium text-slate-100">
                    {entry.dateKey} · {SLOT_LABELS[entry.mealSlot]}:
                  </span>{" "}
                  <span className="text-slate-200">
                    {recipe?.title ?? entry.customTitle ?? "Gericht"}
                  </span>
                  <span className="ml-2 text-xs text-slate-400">
                    ({entry.servings} Port.
                    {recipe ? `, Basis ${recipe.baseServings}` : ""})
                  </span>
                </div>
                <span className="text-xs text-emerald-300">
                  {entry.ingredientsSyncedAt
                    ? "Auf Einkaufsliste abgeglichen"
                    : "Nicht abgeglichen"}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}