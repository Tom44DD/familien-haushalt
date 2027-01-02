"use client";

import React from "react";
import type { MealPlanEntry, Recipe } from "@/types/shopping";

interface PlannedMealsListProps {
  entries: MealPlanEntry[];
  recipeById: Map<string, Recipe>;
  canDelete?: boolean;
  busy?: boolean;
  armedDeleteMealId?: string | null;
  onDeleteMeal?: (entry: MealPlanEntry) => void;
  onClearArmedDelete?: () => void;
}

export function PlannedMealsList({
  entries,
  recipeById,
  canDelete = false,
  busy = false,
  armedDeleteMealId = null,
  onDeleteMeal,
  onClearArmedDelete,
}: PlannedMealsListProps) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
      <h3 className="text-sm font-medium text-slate-100">Geplante Mahlzeiten</h3>
      {entries.length === 0 ? (
        <p className="text-xs text-slate-400">Noch keine Mahlzeiten geplant.</p>
      ) : (
        <ul className="divide-y divide-slate-800/80">
          {entries.map((entry) => {
            const recipeTitle = entry.recipeId
              ? recipeById.get(entry.recipeId)?.title
              : undefined;
            const title = entry.customTitle || recipeTitle || "Mahlzeit";
            const isArmed = armedDeleteMealId === entry.id;

            return (
              <li
                key={entry.id}
                className="flex items-center justify-between gap-3 py-2 text-sm"
              >
                <div className="min-w-0">
                  <div className="truncate font-medium text-slate-100">
                    {title}
                  </div>
                  <div className="text-xs text-slate-400">
                    {entry.dateKey} · {entry.servings} Portionen
                  </div>
                </div>

                {canDelete && onDeleteMeal && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onDeleteMeal(entry)}
                    onBlur={() => {
                      if (isArmed) onClearArmedDelete?.();
                    }}
                    className={`shrink-0 rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                      isArmed
                        ? "border-rose-400 bg-rose-500/25 font-medium text-rose-100"
                        : "border-slate-700 bg-slate-900 text-slate-300 hover:bg-rose-950/60 hover:text-rose-200"
                    }`}
                  >
                    {isArmed ? "Wirklich löschen?" : "Löschen"}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}