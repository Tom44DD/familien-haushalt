"use client";

import React, { useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { LinkedMemberSession } from "@/lib/householdDb";
import {
  addPantryItemToShoppingList,
  upsertPantryItem,
} from "@/lib/shoppingDb";
import {
  AISLE_LABELS_DE,
  DEFAULT_AISLE_ORDER,
  type PantryItem,
  type ShoppingAisleKey,
  type ShoppingStore,
} from "@/types/shopping";

interface PantryManagerProps {
  supabase: SupabaseClient;
  session: LinkedMemberSession;
  pantryItems: PantryItem[];
  stores: ShoppingStore[];
  activeStoreId: string | null;
  onSaved: () => Promise<void> | void;
}

export function PantryManager({
  supabase,
  session,
  pantryItems,
  stores,
  activeStoreId,
  onSaved,
}: PantryManagerProps) {
  const isChild = session.role === "child";

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<ShoppingAisleKey>("pantry");
  const [defaultUnit, setDefaultUnit] = useState("Stk");
  const [inStockQty, setInStockQty] = useState("0");
  const [minQty, setMinQty] = useState("0");
  const [isStaple, setIsStaple] = useState(true);
  const [defaultStoreId, setDefaultStoreId] = useState<string>(
    activeStoreId ?? ""
  );
  const [filterQuery, setFilterQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const filteredItems = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    const list = q
      ? pantryItems.filter(
          (item) =>
            item.name.toLowerCase().includes(q) ||
            AISLE_LABELS_DE[item.category].toLowerCase().includes(q)
        )
      : pantryItems;

    return [...list].sort((a, b) => {
      const aLow = a.minQty > 0 && a.inStockQty < a.minQty ? 1 : 0;
      const bLow = b.minQty > 0 && b.inStockQty < b.minQty ? 1 : 0;
      if (aLow !== bLow) return bLow - aLow;
      if (a.isStaple !== b.isStaple) return a.isStaple ? -1 : 1;
      return a.name.localeCompare(b.name, "de");
    });
  }, [pantryItems, filterQuery]);

  function startNew() {
    setEditingId(null);
    setName("");
    setCategory("pantry");
    setDefaultUnit("Stk");
    setInStockQty("0");
    setMinQty("0");
    setIsStaple(true);
    setDefaultStoreId(activeStoreId ?? "");
    setErrorMsg(null);
  }

  function startEdit(item: PantryItem) {
    setEditingId(item.id);
    setName(item.name);
    setCategory(item.category);
    setDefaultUnit(item.defaultUnit);
    setInStockQty(String(item.inStockQty));
    setMinQty(String(item.minQty));
    setIsStaple(item.isStaple);
    setDefaultStoreId(item.defaultStoreId ?? "");
    setErrorMsg(null);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (isChild) return;
    const trimmed = name.trim();
    if (!trimmed) return;

    setSaving(true);
    setErrorMsg(null);
    try {
      await upsertPantryItem(supabase, session, {
        id: editingId ?? undefined,
        name: trimmed,
        category,
        defaultUnit: defaultUnit.trim() || "Stk",
        inStockQty: Math.max(0, Number(inStockQty) || 0),
        minQty: Math.max(0, Number(minQty) || 0),
        isStaple,
        defaultStoreId: defaultStoreId || null,
      });
      startNew();
      await onSaved();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Vorratsartikel konnte nicht gespeichert werden."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleQuickAdd(item: PantryItem) {
    setBusyId(item.id);
    setErrorMsg(null);
    try {
      await addPantryItemToShoppingList(
        supabase,
        session,
        item,
        activeStoreId
      );
      await onSaved();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Konnte nicht auf die Einkaufsliste gelegt werden."
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold tracking-tight">
            Vorrats- & Stammdatenbank
          </h2>
          <p className="text-xs text-neutral-500">
            Dinge, die ihr immer wieder braucht – dient auch als Grundlage für den
            Essensplan-Check.
          </p>
        </div>
        <input
          type="search"
          placeholder="Suchen…"
          value={filterQuery}
          onChange={(e) => setFilterQuery(e.target.value)}
          className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm"
        />
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {errorMsg}
        </div>
      )}

      {/* Formular nur für Eltern */}
      {!isChild && (
        <form
          onSubmit={handleSave}
          className="flex flex-col gap-3 rounded-xl border border-neutral-200 bg-white p-4 shadow-sm"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">
              {editingId ? "Artikel bearbeiten" : "Neuen Stammartikel anlegen"}
            </h3>
            {editingId && (
              <button
                type="button"
                onClick={startNew}
                className="text-xs text-neutral-500 hover:underline"
              >
                Abbrechen
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              placeholder="z. B. Milch, Eier, Haferflocken…"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="min-w-[180px] flex-1 rounded-lg border border-neutral-300 px-3 py-2 text-sm"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ShoppingAisleKey)}
              className="rounded-lg border border-neutral-300 bg-white px-2.5 py-2 text-sm"
            >
              {DEFAULT_AISLE_ORDER.map((key) => (
                <option key={key} value={key}>
                  {AISLE_LABELS_DE[key]}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={defaultUnit}
              onChange={(e) => setDefaultUnit(e.target.value)}
              placeholder="Einheit"
              className="w-20 rounded-lg border border-neutral-300 px-2 py-2 text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="flex items-center gap-1.5">
              <span className="text-neutral-500">Bestand:</span>
              <input
                type="number"
                step="0.1"
                min="0"
                value={inStockQty}
                onChange={(e) => setInStockQty(e.target.value)}
                className="w-20 rounded-lg border border-neutral-300 px-2 py-1.5"
              />
            </label>

            <label className="flex items-center gap-1.5">
              <span className="text-neutral-500">Mindestmenge:</span>
              <input
                type="number"
                step="0.1"
                min="0"
                value={minQty}
                onChange={(e) => setMinQty(e.target.value)}
                className="w-20 rounded-lg border border-neutral-300 px-2 py-1.5"
              />
            </label>

            {stores.length > 0 && (
              <label className="flex items-center gap-1.5">
                <span className="text-neutral-500">Markt:</span>
                <select
                  value={defaultStoreId}
                  onChange={(e) => setDefaultStoreId(e.target.value)}
                  className="rounded-lg border border-neutral-300 bg-white px-2 py-1.5"
                >
                  <option value="">Kein fester Markt</option>
                  {stores.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={isStaple}
                onChange={(e) => setIsStaple(e.target.checked)}
                className="h-4 w-4 rounded border-neutral-300"
              />
              Immer wieder gebraucht
            </label>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving || !name.trim()}
              className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              {saving ? "Speichert…" : "Speichern"}
            </button>
          </div>
        </form>
      )}

      {/* Liste */}
      {filteredItems.length === 0 ? (
        <div className="rounded-xl border border-dashed border-neutral-300 p-6 text-center text-sm text-neutral-500">
          Noch keine Vorratsartikel vorhanden.
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {filteredItems.map((item) => {
            const isLow = item.minQty > 0 && item.inStockQty < item.minQty;
            return (
              <li
                key={item.id}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5 ${
                  isLow
                    ? "border-amber-300 bg-amber-50"
                    : "border-neutral-200 bg-white"
                }`}
              >
                <div className="flex flex-col">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-neutral-900">
                      {item.name}
                    </span>
                    <span className="text-xs text-neutral-500">
                      {AISLE_LABELS_DE[item.category]}
                    </span>
                    {item.isStaple && (
                      <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-medium text-neutral-700">
                        Stamm
                      </span>
                    )}
                    {isLow && (
                      <span className="rounded-full bg-amber-200 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                        Knapp
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-neutral-500">
                    Bestand: {item.inStockQty} {item.defaultUnit}
                    {item.minQty > 0
                      ? ` · Min: ${item.minQty} ${item.defaultUnit}`
                      : ""}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => void handleQuickAdd(item)}
                    className="rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
                  >
                    + Liste
                  </button>
                  {!isChild && (
                    <button
                      type="button"
                      onClick={() => startEdit(item)}
                      className="rounded-lg border border-neutral-300 px-2.5 py-1.5 text-xs font-medium hover:bg-neutral-100"
                    >
                      Bearbeiten
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}