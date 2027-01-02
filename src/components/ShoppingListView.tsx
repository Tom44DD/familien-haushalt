"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { LinkedMemberSession } from "@/lib/householdDb";
import {
  addPantryItemToShoppingList,
  clearCheckedShoppingItems,
  createShoppingItem,
  deleteShoppingItem,
  fetchShoppingBundle,
  sortShoppingItemsForStore,
  subscribeShoppingRealtime,
  toggleShoppingItemChecked,
  updateShoppingItem,
} from "@/lib/shoppingDb";
import {
  buildShoppingSuggestions,
  type ShoppingSuggestion,
} from "@/lib/shoppingSuggestions";
import {
  AISLE_LABELS_DE,
  DEFAULT_AISLE_ORDER,
  type PantryItem,
  type ShoppingAisleKey,
  type ShoppingBundle,
  type ShoppingItem,
  type ShoppingStore,
} from "@/types/shopping";

interface ShoppingListViewProps {
  supabase: SupabaseClient;
  session: LinkedMemberSession;
}

const EMPTY_BUNDLE: ShoppingBundle = {
  stores: [],
  pantryItems: [],
  items: [],
  recipes: [],
  mealPlanEntries: [],
};

interface EditDraft {
  name: string;
  quantity: string;
  unit: string;
  category: ShoppingAisleKey;
  note: string;
  needsDiscussion: boolean;
}

function formatQty(value: number): string {
  return Number(value.toFixed(2)).toLocaleString("de-DE", {
    maximumFractionDigits: 2,
  });
}

export function ShoppingListView({ supabase, session }: ShoppingListViewProps) {
  const isChild = session.role === "child";

  const [bundle, setBundle] = useState<ShoppingBundle>(EMPTY_BUNDLE);
  const [selectedStoreId, setSelectedStoreId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Eingabeformular für neue Einträge
  const [name, setName] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [unit, setUnit] = useState("Stk");
  const [category, setCategory] = useState<ShoppingAisleKey>("produce");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [activeSuggestionIdx, setActiveSuggestionIdx] = useState(0);

  // Bearbeiten-Zustand
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<EditDraft | null>(null);

  // 2-Klick-Löschen (ohne System-Pop-up)
  const [armedDeleteId, setArmedDeleteId] = useState<string | null>(null);
  const [clearArmed, setClearArmed] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const next = await fetchShoppingBundle(supabase);
      setBundle(next);
      setSelectedStoreId((prev) => {
        if (prev && next.stores.some((s) => s.id === prev)) return prev;
        const def = next.stores.find((s) => s.isDefault) ?? next.stores[0];
        return def?.id ?? "";
      });
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Einkaufsliste konnte nicht geladen werden."
      );
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    void loadData();
    const unsubscribe = subscribeShoppingRealtime(supabase, () => {
      void loadData();
    });
    return unsubscribe;
  }, [loadData, supabase]);

  const activeStore: ShoppingStore | null = useMemo(() => {
    if (!selectedStoreId) return bundle.stores[0] ?? null;
    return bundle.stores.find((s) => s.id === selectedStoreId) ?? null;
  }, [bundle.stores, selectedStoreId]);

  const sortedItems = useMemo(
    () => sortShoppingItemsForStore(bundle.items, activeStore),
    [bundle.items, activeStore]
  );

  const groupedOpenItems = useMemo(() => {
    const order = activeStore?.aisleOrder ?? DEFAULT_AISLE_ORDER;
    const map = new Map<ShoppingAisleKey, ShoppingItem[]>();
    for (const key of order) map.set(key, []);

    for (const item of sortedItems) {
      if (item.checked) continue;
      const list = map.get(item.category) ?? [];
      list.push(item);
      map.set(item.category, list);
    }

    return order
      .map((aisle) => ({ aisle, items: map.get(aisle) ?? [] }))
      .filter((group) => group.items.length > 0);
  }, [activeStore, sortedItems]);

  const checkedItems = useMemo(
    () => sortedItems.filter((item) => item.checked),
    [sortedItems]
  );

  const discussionCount = useMemo(
    () =>
      sortedItems.filter((item) => !item.checked && item.needsDiscussion).length,
    [sortedItems]
  );

  const stapleSuggestions = useMemo(
    () => bundle.pantryItems.filter((p) => p.isStaple),
    [bundle.pantryItems]
  );

  const inputSuggestions = useMemo(
    () => buildShoppingSuggestions(bundle.pantryItems, bundle.items, name, 6),
    [bundle.pantryItems, bundle.items, name]
  );

  function applySuggestion(suggestion: ShoppingSuggestion) {
    setName(suggestion.name);
    setUnit(suggestion.unit);
    setCategory(suggestion.category);
    setSuggestionsOpen(false);
    setActiveSuggestionIdx(0);
  }

  async function handleAddItem(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;

    setSubmitting(true);
    setSuggestionsOpen(false);
    setErrorMsg(null);
    try {
      await createShoppingItem(supabase, session, {
        name: trimmed,
        quantity: Math.max(0.1, Number(quantity) || 1),
        unit: unit.trim() || "Stk",
        category,
        storeId: activeStore?.id ?? null,
        note: note.trim() || null,
      });
      setName("");
      setQuantity("1");
      setNote("");
      await loadData();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Eintrag konnte nicht gespeichert werden."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggle(item: ShoppingItem) {
    const nextChecked = !item.checked;
    setBusyId(item.id);
    setBundle((prev) => ({
      ...prev,
      items: prev.items.map((it) =>
        it.id === item.id
          ? {
              ...it,
              checked: nextChecked,
              checkedById: nextChecked ? session.memberId : null,
            }
          : it
      ),
    }));

    try {
      await toggleShoppingItemChecked(supabase, session, item.id, nextChecked);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Status konnte nicht aktualisiert werden."
      );
      await loadData();
    } finally {
      setBusyId(null);
    }
  }

  function startEdit(item: ShoppingItem) {
    if (isChild) return;
    setArmedDeleteId(null);
    setClearArmed(false);
    setEditingId(item.id);
    setEditDraft({
      name: item.name,
      quantity: String(item.quantity),
      unit: item.unit,
      category: item.category,
      note: item.note ?? "",
      needsDiscussion: item.needsDiscussion,
    });
  }

  async function handleSaveEdit(itemId: string) {
    if (isChild || !editDraft || !editDraft.name.trim()) return;
    setBusyId(itemId);
    setErrorMsg(null);
    try {
      await updateShoppingItem(supabase, session, itemId, {
        name: editDraft.name.trim(),
        quantity: Math.max(0.1, Number(editDraft.quantity) || 1),
        unit: editDraft.unit.trim() || "Stk",
        category: editDraft.category,
        note: editDraft.note.trim() || null,
        needsDiscussion: editDraft.needsDiscussion,
      });
      setEditingId(null);
      setEditDraft(null);
      await loadData();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Änderung konnte nicht gespeichert werden."
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleResolveDiscussion(item: ShoppingItem) {
    if (isChild) return;
    setBusyId(item.id);
    try {
      await updateShoppingItem(supabase, session, item.id, {
        needsDiscussion: false,
      });
      await loadData();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Konnte nicht freigegeben werden."
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteWithDoubleConfirm(item: ShoppingItem) {
    if (isChild) return;
    if (armedDeleteId !== item.id) {
      setArmedDeleteId(item.id);
      setClearArmed(false);
      return;
    }

    setArmedDeleteId(null);
    setBusyId(item.id);
    setErrorMsg(null);
    try {
      await deleteShoppingItem(supabase, session, item.id);
      if (editingId === item.id) {
        setEditingId(null);
        setEditDraft(null);
      }
      await loadData();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Eintrag konnte nicht gelöscht werden."
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleClearChecked() {
    if (isChild || checkedItems.length === 0) return;
    if (!clearArmed) {
      setClearArmed(true);
      setArmedDeleteId(null);
      return;
    }

    setClearArmed(false);
    setBusyId("clear-checked");
    setErrorMsg(null);
    try {
      await clearCheckedShoppingItems(supabase, session);
      await loadData();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Abgehakte Einträge konnten nicht gelöscht werden."
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleQuickAddPantry(pantry: PantryItem) {
    setBusyId(pantry.id);
    try {
      await addPantryItemToShoppingList(
        supabase,
        session,
        pantry,
        activeStore?.id ?? null
      );
      await loadData();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Artikel konnte nicht hinzugefügt werden."
      );
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return (
      <div className="p-4 text-sm text-slate-400">
        Einkaufsliste wird geladen…
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 p-4 text-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-100">
            Einkaufsliste
          </h1>
          <p className="text-xs text-slate-400">
            Live synchronisiert auf allen Geräten
            {discussionCount > 0
              ? ` · ${discussionCount} Wunsch/Wünsche zum Besprechen`
              : ""}
          </p>
        </div>

        {bundle.stores.length > 0 && (
          <label className="flex items-center gap-2 text-sm">
            <span className="text-slate-400">Markt:</span>
            <select
              value={activeStore?.id ?? ""}
              onChange={(e) => setSelectedStoreId(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950/80 px-2.5 py-1.5 text-sm font-medium text-slate-100"
            >
              {bundle.stores.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-950/50 px-3 py-2 text-sm text-rose-200">
          {errorMsg}
        </div>
      )}

      <form
        onSubmit={handleAddItem}
        className="flex flex-col gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3"
      >
        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-[160px] flex-1">
            <input
              type="text"
              placeholder={
                isChild ? "Wunsch für den Einkauf…" : "Artikel hinzufügen…"
              }
              value={name}
              onFocus={() => setSuggestionsOpen(true)}
              onBlur={() => {
                window.setTimeout(() => setSuggestionsOpen(false), 120);
              }}
              onChange={(e) => {
                setName(e.target.value);
                setSuggestionsOpen(true);
                setActiveSuggestionIdx(0);
              }}
              onKeyDown={(e) => {
                if (!suggestionsOpen || inputSuggestions.length === 0) return;
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActiveSuggestionIdx((idx) =>
                    idx + 1 >= inputSuggestions.length ? 0 : idx + 1
                  );
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActiveSuggestionIdx((idx) =>
                    idx - 1 < 0 ? inputSuggestions.length - 1 : idx - 1
                  );
                } else if (e.key === "Enter" && e.altKey) {
                  e.preventDefault();
                  applySuggestion(inputSuggestions[activeSuggestionIdx]);
                } else if (e.key === "Escape") {
                  setSuggestionsOpen(false);
                }
              }}
              required
              autoComplete="off"
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
            />

            {suggestionsOpen && inputSuggestions.length > 0 && (
              <ul
                role="listbox"
                className="absolute left-0 right-0 top-full z-20 mt-1 overflow-hidden rounded-lg border border-slate-700 bg-slate-900 shadow-lg"
              >
                {inputSuggestions.map((suggestion, idx) => {
                  const active = idx === activeSuggestionIdx;
                  return (
                    <li key={suggestion.key}>
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          applySuggestion(suggestion);
                        }}
                        className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm transition-colors ${
                          active
                            ? "bg-emerald-500/20 text-emerald-100"
                            : "text-slate-100 hover:bg-slate-800"
                        }`}
                      >
                        <span className="truncate font-medium">
                          {suggestion.name}
                        </span>
                        <span className="shrink-0 text-[11px] text-slate-400">
                          {AISLE_LABELS_DE[suggestion.category]} ·{" "}
                          {suggestion.unit} ·{" "}
                          {suggestion.source === "pantry" ? "Vorrat" : "Verlauf"}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <input
            type="number"
            step="0.1"
            min="0.1"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            className="w-20 rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm text-slate-100"
            aria-label="Menge"
          />
          <input
            type="text"
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
            placeholder="Einheit"
            className="w-20 rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm text-slate-100"
            aria-label="Einheit"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as ShoppingAisleKey)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-sm text-slate-100"
          >
            {DEFAULT_AISLE_ORDER.map((key) => (
              <option key={key} value={key}>
                {AISLE_LABELS_DE[key]}
              </option>
            ))}
          </select>

          <input
            type="text"
            placeholder="Notiz (optional)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="min-w-[140px] flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
          />

          <button
            type="submit"
            disabled={submitting || !name.trim()}
            className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            {isChild ? "Auf die Liste (zum Besprechen)" : "Hinzufügen"}
          </button>
        </div>
      </form>

      {stapleSuggestions.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Immer wieder gebraucht
          </span>
          <div className="flex flex-wrap gap-1.5">
            {stapleSuggestions.map((pantry) => (
              <button
                key={pantry.id}
                type="button"
                disabled={busyId === pantry.id}
                onClick={() => void handleQuickAddPantry(pantry)}
                className="rounded-full border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
              >
                + {pantry.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {groupedOpenItems.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-700 p-6 text-center text-sm text-slate-400">
          Alles erledigt – die Einkaufsliste ist leer.
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {groupedOpenItems.map(({ aisle, items }) => (
            <section key={aisle} className="flex flex-col gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                {AISLE_LABELS_DE[aisle]}
              </h2>
              <ul className="flex flex-col gap-1.5">
                {items.map((item) => {
                  const isMiaItem = item.addedByRole === "child";
                  const isPendingMia = isMiaItem && item.needsDiscussion;
                  const isApprovedMia = isMiaItem && !item.needsDiscussion;

                  const rowClasses = isPendingMia
                    ? "border-amber-500/60 bg-amber-950/45 text-amber-100"
                    : isApprovedMia
                      ? "border-pink-400/55 bg-pink-950/35 text-pink-100"
                      : "border-slate-800 bg-slate-950/75 text-slate-100";

                  const isEditing = editingId === item.id && editDraft;

                  return (
                    <li
                      key={item.id}
                      className={`rounded-xl border px-3 py-2.5 transition-colors ${rowClasses}`}
                    >
                      {isEditing ? (
                        <div className="flex flex-col gap-2">
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                            <input
                              type="text"
                              value={editDraft.name}
                              onChange={(e) =>
                                setEditDraft({
                                  ...editDraft,
                                  name: e.target.value,
                                })
                              }
                              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-slate-100 sm:col-span-6"
                            />
                            <input
                              type="number"
                              step="0.1"
                              min="0.1"
                              value={editDraft.quantity}
                              onChange={(e) =>
                                setEditDraft({
                                  ...editDraft,
                                  quantity: e.target.value,
                                })
                              }
                              className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-slate-100 sm:col-span-2"
                            />
                            <input
                              type="text"
                              value={editDraft.unit}
                              onChange={(e) =>
                                setEditDraft({
                                  ...editDraft,
                                  unit: e.target.value,
                                })
                              }
                              className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-slate-100 sm:col-span-2"
                            />
                            <select
                              value={editDraft.category}
                              onChange={(e) =>
                                setEditDraft({
                                  ...editDraft,
                                  category: e.target.value as ShoppingAisleKey,
                                })
                              }
                              className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-slate-100 sm:col-span-2"
                            >
                              {DEFAULT_AISLE_ORDER.map((key) => (
                                <option key={key} value={key}>
                                  {AISLE_LABELS_DE[key]}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-1 flex-wrap items-center gap-3">
                              <input
                                type="text"
                                placeholder="Notiz (optional)"
                                value={editDraft.note}
                                onChange={(e) =>
                                  setEditDraft({
                                    ...editDraft,
                                    note: e.target.value,
                                  })
                                }
                                className="min-w-[160px] flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-100"
                              />
                              {isMiaItem && (
                                <label className="flex items-center gap-1.5 text-xs text-pink-200">
                                  <input
                                    type="checkbox"
                                    checked={!editDraft.needsDiscussion}
                                    onChange={(e) =>
                                      setEditDraft({
                                        ...editDraft,
                                        needsDiscussion: !e.target.checked,
                                      })
                                    }
                                    className="h-3.5 w-3.5 accent-pink-400"
                                  />
                                  Freigegeben
                                </label>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busyId === item.id}
                                onClick={() => void handleSaveEdit(item.id)}
                                className="rounded-md bg-emerald-500 px-2.5 py-1 text-xs font-medium text-slate-950 hover:bg-emerald-400"
                              >
                                Speichern
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingId(null);
                                  setEditDraft(null);
                                }}
                                className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800"
                              >
                                Abbrechen
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                            <input
                              type="checkbox"
                              checked={item.checked}
                              disabled={busyId === item.id}
                              onChange={() => void handleToggle(item)}
                              className="mt-0.5 h-5 w-5 shrink-0 rounded border-slate-600 accent-emerald-500"
                            />
                            <div className="flex min-w-0 flex-col">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`text-sm font-medium ${
                                    isPendingMia
                                      ? "text-amber-100"
                                      : isApprovedMia
                                        ? "text-pink-200"
                                        : "text-slate-100"
                                  }`}
                                >
                                  {item.name}
                                </span>
                                <span className="text-xs text-slate-400">
                                  {formatQty(item.quantity)} {item.unit}
                                </span>
                                {isPendingMia && (
                                  <span className="rounded-full border border-amber-400/50 bg-amber-500/20 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                                    Mit Mia besprechen
                                  </span>
                                )}
                                {isApprovedMia && (
                                  <span className="rounded-full border border-pink-400/55 bg-pink-500/20 px-2 py-0.5 text-[11px] font-semibold text-pink-200">
                                    Von Mia · Freigegeben
                                  </span>
                                )}
                              </div>
                              {item.note && (
                                <span className="text-xs text-slate-400">
                                  {item.note}
                                </span>
                              )}
                            </div>
                          </label>

                          {!isChild && (
                            <div className="flex shrink-0 items-center gap-1.5">
                              {isPendingMia && (
                                <button
                                  type="button"
                                  disabled={busyId === item.id}
                                  onClick={() => void handleResolveDiscussion(item)}
                                  className="rounded-md border border-amber-400/50 bg-amber-500/20 px-2 py-1 text-xs font-medium text-amber-100 hover:bg-amber-500/30"
                                >
                                  OK
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={busyId === item.id}
                                onClick={() => startEdit(item)}
                                className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200 hover:bg-slate-800"
                              >
                                Bearbeiten
                              </button>
                              <button
                                type="button"
                                disabled={busyId === item.id}
                                onClick={() =>
                                  void handleDeleteWithDoubleConfirm(item)
                                }
                                className={`rounded-md border px-2 py-1 text-xs transition-colors ${
                                  armedDeleteId === item.id
                                    ? "border-rose-400 bg-rose-500/25 font-medium text-rose-100"
                                    : "border-slate-700 bg-slate-900 text-slate-300 hover:bg-rose-950/60 hover:text-rose-200"
                                }`}
                                aria-label={`${item.name} löschen`}
                              >
                                {armedDeleteId === item.id
                                  ? "Wirklich löschen?"
                                  : "Löschen"}
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      {checkedItems.length > 0 && (
        <section className="flex flex-col gap-2 border-t border-slate-800 pt-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Im Wagen ({checkedItems.length})
            </h2>
            {!isChild && (
              <button
                type="button"
                disabled={busyId === "clear-checked"}
                onClick={() => void handleClearChecked()}
                className={`text-xs font-medium hover:underline disabled:opacity-50 ${
                  clearArmed ? "text-rose-300" : "text-rose-400"
                }`}
              >
                {clearArmed ? "Wirklich alle löschen?" : "Abgehakte löschen"}
              </button>
            )}
          </div>
          <ul className="flex flex-col gap-1.5">
            {checkedItems.map((item) => {
              const isMiaItem = item.addedByRole === "child";
              return (
                <li
                  key={item.id}
                  className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2 opacity-80 ${
                    isMiaItem
                      ? "border-pink-400/45 bg-pink-950/25 text-pink-200"
                      : "border-slate-800 bg-slate-950/50 text-slate-400"
                  }`}
                >
                  <label className="flex flex-1 cursor-pointer items-center gap-3">
                    <input
                      type="checkbox"
                      checked={item.checked}
                      disabled={busyId === item.id}
                      onChange={() => void handleToggle(item)}
                      className="h-4 w-4 rounded border-slate-600 accent-emerald-500"
                    />
                    <span className="text-sm line-through">
                      {item.name} ({formatQty(item.quantity)} {item.unit})
                    </span>
                    {isMiaItem && (
                      <span className="rounded-full border border-pink-400/45 bg-pink-500/15 px-2 py-0.5 text-[10px] font-medium text-pink-200">
                        Mia
                      </span>
                    )}
                  </label>
                  {!isChild && (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleDeleteWithDoubleConfirm(item)}
                      className={`text-xs ${
                        armedDeleteId === item.id
                          ? "font-medium text-rose-300"
                          : "text-slate-400 hover:text-rose-300"
                      }`}
                    >
                      {armedDeleteId === item.id
                        ? "Wirklich löschen?"
                        : "Löschen"}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}