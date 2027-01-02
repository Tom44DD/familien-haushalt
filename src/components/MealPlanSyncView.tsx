"use client";

import React, { useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PlannedMealsList } from "@/components/meal-plan/PlannedMealsList";
import {
  RecipeEditorForm,
  type IngredientDraft,
} from "@/components/meal-plan/RecipeEditorForm";
import { RecipeLibraryList } from "@/components/meal-plan/RecipeLibraryList";
import type { LinkedMemberSession } from "@/lib/householdDb";
import {
  deleteMealPlanEntry,
  upsertRecipeWithIngredients,
} from "@/lib/shoppingDb";
import {
  AISLE_LABELS_DE,
  type MealPlanEntry,
  type MealSlot,
  type PantryItem,
  type Recipe,
  type ShoppingAisleKey,
  type ShoppingItem,
  type ShoppingStore,
} from "@/types/shopping";

interface MealPlanSyncViewProps {
  supabase: SupabaseClient;
  session: LinkedMemberSession;
  recipes: Recipe[];
  mealPlanEntries: MealPlanEntry[];
  pantryItems: PantryItem[];
  shoppingItems: ShoppingItem[];
  stores: ShoppingStore[];
  activeStoreId: string | null;
  onSaved: () => Promise<void> | void;
}

interface CheckableIngredient {
  key: string;
  name: string;
  scaledAmount: number;
  unit: string;
  category: ShoppingAisleKey;
  pantryItemId: string | null;
  buy: boolean;
}

const SLOT_LABELS: Record<MealSlot, string> = {
  breakfast: "Frühstück",
  lunch: "Mittagessen",
  dinner: "Abendessen",
  snack: "Snack",
};

function todayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function makeId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function formatQty(value: number): string {
  return Number(value.toFixed(2)).toLocaleString("de-DE", {
    maximumFractionDigits: 2,
  });
}

function emptyIngredientDraft(): IngredientDraft {
  return { name: "", amount: "1", unit: "Stk", category: "produce" };
}

export function MealPlanSyncView({
  supabase,
  session,
  recipes,
  mealPlanEntries,
  shoppingItems,
  activeStoreId,
  onSaved,
}: MealPlanSyncViewProps) {
  const isParent = session.role === "parent";

  const [dateKey, setDateKey] = useState(todayKey);
  const [mealSlot, setMealSlot] = useState<MealSlot>("dinner");
  const [selectedRecipeId, setSelectedRecipeId] = useState<string>(
    recipes[0]?.id ?? ""
  );
  const [plannedServings, setPlannedServings] = useState(
    String(recipes[0]?.baseServings ?? 3)
  );
  const [checklist, setChecklist] = useState<CheckableIngredient[]>([]);

  const [editingRecipeId, setEditingRecipeId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [baseServings, setBaseServings] = useState("3");
  const [ingredients, setIngredients] = useState<IngredientDraft[]>([
    emptyIngredientDraft(),
  ]);

  const [armedDeleteRecipeId, setArmedDeleteRecipeId] = useState<string | null>(
    null
  );
  const [armedDeleteMealId, setArmedDeleteMealId] = useState<string | null>(
    null
  );

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const recipeById = useMemo(
    () => new Map(recipes.map((r) => [r.id, r])),
    [recipes]
  );

  const selectedRecipe = selectedRecipeId
    ? recipeById.get(selectedRecipeId) ?? null
    : null;

  const scaleFactor = useMemo(() => {
    const plan = Math.max(1, Number(plannedServings) || 1);
    const base = Math.max(1, selectedRecipe?.baseServings ?? 1);
    return plan / base;
  }, [plannedServings, selectedRecipe]);

  useEffect(() => {
    if (!selectedRecipeId && recipes[0]) {
      setSelectedRecipeId(recipes[0].id);
      setPlannedServings(String(recipes[0].baseServings));
    }
  }, [recipes, selectedRecipeId]);

  useEffect(() => {
    if (!selectedRecipe) {
      setChecklist([]);
      return;
    }

    const plan = Math.max(1, Number(plannedServings) || 1);
    const base = Math.max(1, selectedRecipe.baseServings || 1);
    const factor = plan / base;

    setChecklist((prev) => {
      const prevBuyMap = new Map(prev.map((row) => [row.key, row.buy]));
      return selectedRecipe.ingredients.map((ing, idx) => {
        const key = ing.id || `${ing.name}-${ing.unit}-${idx}`;
        const scaledAmount = Number(
          Math.max(0.1, ing.amount * factor).toFixed(2)
        );
        return {
          key,
          name: ing.name,
          scaledAmount,
          unit: ing.unit,
          category: ing.category,
          pantryItemId: ing.pantryItemId,
          buy: prevBuyMap.has(key) ? Boolean(prevBuyMap.get(key)) : true,
        };
      });
    });
  }, [selectedRecipe, plannedServings]);

  function toggleIngredientBuy(key: string) {
    setChecklist((prev) =>
      prev.map((row) => (row.key === key ? { ...row, buy: !row.buy } : row))
    );
  }

  function setAllIngredientsBuy(buy: boolean) {
    setChecklist((prev) => prev.map((row) => ({ ...row, buy })));
  }

  function addIngredientRow() {
    setIngredients((prev) => [
      ...prev,
      { name: "", amount: "1", unit: "Stk", category: "other" },
    ]);
  }

  function removeIngredientRow(index: number) {
    setIngredients((prev) => {
      if (prev.length <= 1) return [emptyIngredientDraft()];
      return prev.filter((_, idx) => idx !== index);
    });
  }

  function updateIngredientRow(
    index: number,
    patch: Partial<IngredientDraft>
  ) {
    setIngredients((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row))
    );
  }

  function startEditRecipe(recipe: Recipe) {
    setArmedDeleteRecipeId(null);
    setArmedDeleteMealId(null);
    setEditingRecipeId(recipe.id);
    setTitle(recipe.title);
    setBaseServings(String(recipe.baseServings));
    setIngredients(
      recipe.ingredients.length > 0
        ? recipe.ingredients.map((ing) => ({
            id: ing.id,
            name: ing.name,
            amount: String(ing.amount),
            unit: ing.unit,
            category: ing.category,
          }))
        : [emptyIngredientDraft()]
    );
    setStatusMsg(null);
  }

  function cancelEditRecipe() {
    setEditingRecipeId(null);
    setTitle("");
    setBaseServings("3");
    setIngredients([emptyIngredientDraft()]);
  }

  async function handleSaveRecipe(e: React.FormEvent) {
    e.preventDefault();
    if (!isParent || !title.trim()) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const wasEditing = Boolean(editingRecipeId);
      const saved = await upsertRecipeWithIngredients(supabase, session, {
        id: editingRecipeId ?? undefined,
        title: title.trim(),
        baseServings: Math.max(1, Number(baseServings) || 3),
        ingredients: ingredients
          .filter((i) => i.name.trim().length > 0)
          .map((i) => ({
            id: i.id,
            name: i.name.trim(),
            amount: Math.max(0.1, Number(i.amount) || 1),
            unit: i.unit.trim() || "Stk",
            category: i.category,
          })),
      });
      setSelectedRecipeId(saved.id);
      setPlannedServings(String(saved.baseServings));
      cancelEditRecipe();
      setStatusMsg(
        wasEditing
          ? `Gericht „${saved.title}“ aktualisiert.`
          : `Gericht „${saved.title}“ gespeichert.`
      );
      await onSaved();
    } catch (err) {
      setStatusMsg(
        err instanceof Error ? err.message : "Fehler beim Speichern."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteRecipe(recipe: Recipe) {
    if (!isParent) return;
    if (armedDeleteRecipeId !== recipe.id) {
      setArmedDeleteRecipeId(recipe.id);
      return;
    }

    setArmedDeleteRecipeId(null);
    setBusy(true);
    setStatusMsg(null);
    try {
      const { error: ingError } = await supabase
        .from("recipe_ingredients")
        .delete()
        .eq("recipe_id", recipe.id);
      if (ingError) throw ingError;

      const { error: recipeError } = await supabase
        .from("recipes")
        .delete()
        .eq("id", recipe.id);
      if (recipeError) throw recipeError;

      if (editingRecipeId === recipe.id) cancelEditRecipe();
      if (selectedRecipeId === recipe.id) setSelectedRecipeId("");
      setStatusMsg(`Gericht „${recipe.title}“ gelöscht.`);
      await onSaved();
    } catch (err) {
      setStatusMsg(
        err instanceof Error ? err.message : "Fehler beim Löschen."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteMealEntry(entry: MealPlanEntry) {
    if (!isParent) return;
    if (armedDeleteMealId !== entry.id) {
      setArmedDeleteMealId(entry.id);
      return;
    }

    setArmedDeleteMealId(null);
    setBusy(true);
    setStatusMsg(null);
    try {
      await deleteMealPlanEntry(supabase, session, entry.id);
      setStatusMsg("Geplante Mahlzeit gelöscht.");
      await onSaved();
    } catch (err) {
      setStatusMsg(
        err instanceof Error
          ? err.message
          : "Geplante Mahlzeit konnte nicht gelöscht werden."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handlePlanAndSync(e: React.FormEvent) {
    e.preventDefault();
    if (!isParent || !selectedRecipe) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const now = new Date().toISOString();
      const entryId = makeId("meal");
      const servings = Math.max(1, Number(plannedServings) || 3);

      const { error: insertError } = await supabase
        .from("meal_plan_entries")
        .insert({
          id: entryId,
          date_key: dateKey,
          meal_slot: mealSlot,
          recipe_id: selectedRecipe.id,
          custom_title: selectedRecipe.title,
          servings,
          ingredients_synced_at: now,
          updated_at: now,
        });
      if (insertError) throw insertError;

      const selectedToBuy = checklist.filter((row) => row.buy);
      let addedCount = 0;
      let updatedCount = 0;

      for (const ing of selectedToBuy) {
        const existing = shoppingItems.find(
          (item) =>
            !item.checked &&
            item.unit.trim().toLowerCase() === ing.unit.trim().toLowerCase() &&
            item.name.trim().toLowerCase() === ing.name.trim().toLowerCase()
        );

        if (existing) {
          const nextQty = Number(
            (existing.quantity + ing.scaledAmount).toFixed(2)
          );
          const { error } = await supabase
            .from("shopping_items")
            .update({
              quantity: nextQty,
              meal_plan_id: existing.mealPlanId ?? entryId,
              updated_at: now,
            })
            .eq("id", existing.id);
          if (error) throw error;
          updatedCount += 1;
        } else {
          const { error } = await supabase.from("shopping_items").insert({
            id: makeId("shop"),
            store_id: activeStoreId ?? null,
            pantry_item_id: ing.pantryItemId,
            meal_plan_id: entryId,
            name: ing.name.trim(),
            quantity: ing.scaledAmount,
            unit: ing.unit.trim() || "Stk",
            category: ing.category,
            checked: false,
            checked_by_id: null,
            added_by_id: session.memberId,
            added_by_role: "parent",
            needs_discussion: false,
            note: `Essensplan: ${selectedRecipe.title}`,
            sort_order: 0,
            updated_at: now,
          });
          if (error) throw error;
          addedCount += 1;
        }
      }

      setStatusMsg(
        `„${selectedRecipe.title}“ eingeplant: ${addedCount} neu auf Liste, ${updatedCount} ergänzt (${checklist.length - selectedToBuy.length} als „da“ übersprungen).`
      );
      await onSaved();
    } catch (err) {
      setStatusMsg(
        err instanceof Error ? err.message : "Synchronisierung fehlgeschlagen."
      );
    } finally {
      setBusy(false);
    }
  }

  const buyCount = checklist.filter((row) => row.buy).length;

  return (
    <section className="flex flex-col gap-5 p-2 sm:p-4">
      <header>
        <h2 className="text-lg font-semibold text-slate-100">
          Essensplan &amp; Gerichte-Datenbank
        </h2>
        <p className="text-xs text-slate-400">
          Gericht wählen, Zutaten direkt abhaken (was da ist, abwählen) und den
          Rest auf die Einkaufsliste übernehmen.
        </p>
      </header>

      {statusMsg && (
        <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
          {statusMsg}
        </div>
      )}

      {isParent && (
        <form
          onSubmit={handlePlanAndSync}
          className="flex flex-col gap-3 rounded-xl border border-slate-700/80 bg-slate-950/60 p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-medium text-slate-100">
              Gericht einplanen &amp; Zutaten abhaken
            </h3>
            {selectedRecipe && (
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                Basis: {selectedRecipe.baseServings} Port. · Faktor ×
                {scaleFactor.toLocaleString("de-DE", {
                  maximumFractionDigits: 2,
                })}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
            <input
              type="date"
              aria-label="Datum"
              value={dateKey}
              onChange={(e) => setDateKey(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-sm text-slate-100 sm:col-span-3"
            />
            <select
              aria-label="Mahlzeit"
              value={mealSlot}
              onChange={(e) => setMealSlot(e.target.value as MealSlot)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-sm text-slate-100 sm:col-span-3"
            >
              {Object.entries(SLOT_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
            <select
              aria-label="Gericht"
              value={selectedRecipeId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedRecipeId(nextId);
                const r = recipeById.get(nextId);
                if (r) setPlannedServings(String(r.baseServings));
              }}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-sm text-slate-100 sm:col-span-4"
            >
              <option value="">— Gericht wählen —</option>
              {recipes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title} (Basis: {r.baseServings})
                </option>
              ))}
            </select>
            <label className="flex flex-col gap-1 sm:col-span-2">
              <span className="text-[11px] text-slate-400">Portionen (Plan)</span>
              <input
                type="number"
                min={1}
                step={1}
                aria-label="Portionen für diesen Essensplan"
                value={plannedServings}
                onChange={(e) => setPlannedServings(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-sm text-slate-100"
              />
            </label>
          </div>

          {selectedRecipe && (
            <div className="flex flex-col gap-2 rounded-lg border border-slate-800 bg-slate-900/70 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-200">
                  Zutaten für {plannedServings || 1} Portionen ({buyCount} von{" "}
                  {checklist.length} auf Einkaufsliste)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAllIngredientsBuy(true)}
                    className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-700"
                  >
                    Alle kaufen
                  </button>
                  <button
                    type="button"
                    onClick={() => setAllIngredientsBuy(false)}
                    className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-700"
                  >
                    Alle da
                  </button>
                </div>
              </div>

              {checklist.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Für dieses Gericht sind keine Zutaten hinterlegt.
                </p>
              ) : (
                <ul className="divide-y divide-slate-800/80">
                  {checklist.map((row) => (
                    <li key={row.key}>
                      <label className="flex cursor-pointer items-center justify-between gap-3 py-1.5 text-sm">
                        <span className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={row.buy}
                            onChange={() => toggleIngredientBuy(row.key)}
                            className="h-4 w-4 accent-emerald-500"
                          />
                          <span
                            className={
                              row.buy
                                ? "text-slate-100"
                                : "text-slate-500 line-through"
                            }
                          >
                            {row.name}
                          </span>
                        </span>
                        <span className="text-xs text-slate-400">
                          {formatQty(row.scaledAmount)} {row.unit} ·{" "}
                          {AISLE_LABELS_DE[row.category]}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={busy || !selectedRecipe}
            className="w-fit rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-slate-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-45"
          >
            Einplanen &amp; {buyCount} Zutaten auf Liste
          </button>
        </form>
      )}

      {isParent && (
        <RecipeLibraryList
          recipes={recipes}
          busy={busy}
          armedDeleteRecipeId={armedDeleteRecipeId}
          onSelectRecipe={(recipe) => {
            setSelectedRecipeId(recipe.id);
            setPlannedServings(String(recipe.baseServings));
            setStatusMsg(`„${recipe.title}“ oben zum Einplanen ausgewählt.`);
          }}
          onEditRecipe={startEditRecipe}
          onDeleteRecipe={(recipe) => void handleDeleteRecipe(recipe)}
          onClearArmedDelete={() => setArmedDeleteRecipeId(null)}
        />
      )}

      {isParent && (
        <RecipeEditorForm
          editingRecipeId={editingRecipeId}
          title={title}
          baseServings={baseServings}
          ingredients={ingredients}
          busy={busy}
          onTitleChange={setTitle}
          onBaseServingsChange={setBaseServings}
          onIngredientChange={updateIngredientRow}
          onAddIngredient={addIngredientRow}
          onRemoveIngredient={removeIngredientRow}
          onCancelEdit={cancelEditRecipe}
          onSubmit={(e) => void handleSaveRecipe(e)}
        />
      )}

      <PlannedMealsList
        entries={mealPlanEntries}
        recipeById={recipeById}
        canDelete={isParent}
        busy={busy}
        armedDeleteMealId={armedDeleteMealId}
        onDeleteMeal={(entry) => void handleDeleteMealEntry(entry)}
        onClearArmedDelete={() => setArmedDeleteMealId(null)}
      />
    </section>
  );
}