"use client";

import React from "react";
import {
  AISLE_LABELS_DE,
  DEFAULT_AISLE_ORDER,
  type ShoppingAisleKey,
} from "@/types/shopping";

export interface IngredientDraft {
  id?: string;
  name: string;
  amount: string;
  unit: string;
  category: ShoppingAisleKey;
}

const UNIT_OPTIONS = [
  { value: "Stk", label: "Stück (Stk)" },
  { value: "Packung", label: "Packung" },
  { value: "l", label: "Liter (l)" },
  { value: "g", label: "Gramm (g)" },
  { value: "ml", label: "Milliliter (ml)" },
  { value: "kg", label: "Kilogramm (kg)" },
  { value: "EL", label: "Esslöffel (EL)" },
  { value: "TL", label: "Teelöffel (TL)" },
  { value: "Dose", label: "Dose" },
  { value: "Bund", label: "Bund" },
] as const;

function buildUnitOptions(currentUnit: string): { value: string; label: string }[] {
  const trimmed = currentUnit.trim();
  if (!trimmed) return [...UNIT_OPTIONS];
  const exists = UNIT_OPTIONS.some(
    (opt) => opt.value.toLowerCase() === trimmed.toLowerCase()
  );
  if (exists) return [...UNIT_OPTIONS];
  return [{ value: trimmed, label: trimmed }, ...UNIT_OPTIONS];
}

interface RecipeEditorFormProps {
  editingRecipeId: string | null;
  title: string;
  baseServings: string;
  ingredients: IngredientDraft[];
  busy: boolean;
  onTitleChange: (value: string) => void;
  onBaseServingsChange: (value: string) => void;
  onIngredientChange: (index: number, patch: Partial<IngredientDraft>) => void;
  onAddIngredient: () => void;
  onRemoveIngredient: (index: number) => void;
  onCancelEdit: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function RecipeEditorForm({
  editingRecipeId,
  title,
  baseServings,
  ingredients,
  busy,
  onTitleChange,
  onBaseServingsChange,
  onIngredientChange,
  onAddIngredient,
  onRemoveIngredient,
  onCancelEdit,
  onSubmit,
}: RecipeEditorFormProps) {
  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-3 rounded-xl border border-slate-700/80 bg-slate-950/60 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium text-slate-100">
          {editingRecipeId
            ? "Gericht bearbeiten"
            : "Neues Gericht in Datenbank speichern"}
        </h3>
        {editingRecipeId && (
          <button
            type="button"
            onClick={onCancelEdit}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800"
          >
            Bearbeitung abbrechen
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <input
          type="text"
          placeholder="z. B. Spaghetti Bolognese, Pfannkuchen..."
          value={title}
          onChange={(e) => onTitleChange(e.target.value)}
          className="min-w-[220px] flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
        />
        <label className="flex flex-col gap-1 text-xs text-slate-300">
          <span>Basis-Portionen (Rezept)</span>
          <input
            type="number"
            min={1}
            step={1}
            value={baseServings}
            onChange={(e) => onBaseServingsChange(e.target.value)}
            className="w-32 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-sm text-slate-100"
          />
        </label>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Zutaten (für Basis-Portionen)
        </span>
        {ingredients.map((ing, idx) => (
          <div key={idx} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
            <input
              type="text"
              placeholder="Zutat"
              value={ing.name}
              onChange={(e) => onIngredientChange(idx, { name: e.target.value })}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-slate-100 placeholder:text-slate-500 sm:col-span-5"
            />
            <input
              type="number"
              min={0.1}
              step="any"
              aria-label="Menge"
              value={ing.amount}
              onChange={(e) =>
                onIngredientChange(idx, { amount: e.target.value })
              }
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-slate-100 sm:col-span-2"
            />
            <select
              aria-label="Einheit"
              value={ing.unit}
              onChange={(e) => onIngredientChange(idx, { unit: e.target.value })}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-slate-100 sm:col-span-2"
            >
              {buildUnitOptions(ing.unit).map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <select
              aria-label="Warengruppe"
              value={ing.category}
              onChange={(e) =>
                onIngredientChange(idx, {
                  category: e.target.value as ShoppingAisleKey,
                })
              }
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-slate-100 sm:col-span-2"
            >
              {DEFAULT_AISLE_ORDER.map((aisle) => (
                <option key={aisle} value={aisle}>
                  {AISLE_LABELS_DE[aisle]}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => onRemoveIngredient(idx)}
              aria-label="Zutat entfernen"
              className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-slate-300 hover:bg-rose-950/60 hover:text-rose-200 sm:col-span-1"
            >
              ×
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={onAddIngredient}
          className="w-fit rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
        >
          + Zutat hinzufügen
        </button>
      </div>

      <button
        type="submit"
        disabled={busy || !title.trim()}
        className="w-fit rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-slate-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-45"
      >
        {editingRecipeId ? "Änderungen speichern" : "Gericht speichern"}
      </button>
    </form>
  );
}