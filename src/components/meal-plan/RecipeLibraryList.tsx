"use client";

import React, { useState } from "react";
import type { Recipe } from "@/types/shopping";

interface RecipeLibraryListProps {
  recipes: Recipe[];
  busy: boolean;
  armedDeleteRecipeId: string | null;
  onSelectRecipe: (recipe: Recipe) => void;
  onEditRecipe: (recipe: Recipe) => void;
  onDeleteRecipe: (recipe: Recipe) => void;
  onClearArmedDelete: () => void;
}

function formatQty(value: number): string {
  return Number(value.toFixed(2)).toLocaleString("de-DE", {
    maximumFractionDigits: 2,
  });
}

export function RecipeLibraryList({
  recipes,
  busy,
  armedDeleteRecipeId,
  onSelectRecipe,
  onEditRecipe,
  onDeleteRecipe,
  onClearArmedDelete,
}: RecipeLibraryListProps) {
  const [expandedRecipeId, setExpandedRecipeId] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-medium text-slate-200">
        Gespeicherte Gerichte ({recipes.length})
      </h3>
      {recipes.length === 0 ? (
        <p className="text-xs text-slate-400">
          Noch keine Gerichte in der Datenbank gespeichert.
        </p>
      ) : (
        <ul className="divide-y divide-slate-800 rounded-xl border border-slate-700/80 bg-slate-950/60">
          {recipes.map((recipe) => {
            const isExpanded = expandedRecipeId === recipe.id;
            const isArmed = armedDeleteRecipeId === recipe.id;
            return (
              <li key={recipe.id} className="px-3.5 py-2.5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedRecipeId(isExpanded ? null : recipe.id)
                      }
                      className="font-medium text-slate-100 hover:text-emerald-300"
                    >
                      {recipe.title}
                    </button>
                    <span className="ml-2 text-xs text-slate-400">
                      Basis: {recipe.baseServings} Port. ·{" "}
                      {recipe.ingredients.length} Zutaten
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onSelectRecipe(recipe)}
                      className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800"
                    >
                      Auswählen
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onEditRecipe(recipe)}
                      className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800"
                    >
                      Bearbeiten
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onDeleteRecipe(recipe)}
                      onBlur={() => {
                        if (armedDeleteRecipeId === recipe.id) {
                          onClearArmedDelete();
                        }
                      }}
                      className={`rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                        isArmed
                          ? "border-rose-400 bg-rose-500/25 font-medium text-rose-100"
                          : "border-slate-700 bg-slate-900 text-slate-300 hover:bg-rose-950/60 hover:text-rose-200"
                      }`}
                    >
                      {isArmed ? "Wirklich löschen?" : "Löschen"}
                    </button>
                  </div>
                </div>

                {isExpanded && recipe.ingredients.length > 0 && (
                  <ul className="mt-2 flex flex-wrap gap-1.5 border-t border-slate-800/80 pt-2">
                    {recipe.ingredients.map((ing) => (
                      <li
                        key={ing.id}
                        className="rounded-md border border-slate-800 bg-slate-900/80 px-2 py-0.5 text-xs text-slate-300"
                      >
                        {ing.name}: {formatQty(ing.amount)} {ing.unit}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}