"use client";

import React, { useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { LinkedMemberSession } from "@/lib/householdDb";
import { upsertShoppingStore } from "@/lib/shoppingDb";
import {
  AISLE_LABELS_DE,
  DEFAULT_AISLE_ORDER,
  type ShoppingAisleKey,
  type ShoppingStore,
} from "@/types/shopping";

interface ShoppingStoresManagerProps {
  supabase: SupabaseClient;
  session: LinkedMemberSession;
  stores: ShoppingStore[];
  onSaved: () => Promise<void> | void;
}

export function ShoppingStoresManager({
  supabase,
  session,
  stores,
  onSaved,
}: ShoppingStoresManagerProps) {
  const isChild = session.role === "child";

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [aisleOrder, setAisleOrder] = useState<ShoppingAisleKey[]>([
    ...DEFAULT_AISLE_ORDER,
  ]);
  const [isDefault, setIsDefault] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const sortedStores = useMemo(
    () =>
      [...stores].sort((a, b) => {
        if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        return a.name.localeCompare(b.name, "de");
      }),
    [stores]
  );

  function startNew() {
    setEditingId(null);
    setName("");
    setAisleOrder([...DEFAULT_AISLE_ORDER]);
    setIsDefault(stores.length === 0);
    setErrorMsg(null);
  }

  function startEdit(store: ShoppingStore) {
    setEditingId(store.id);
    setName(store.name);
    setAisleOrder([...store.aisleOrder]);
    setIsDefault(store.isDefault);
    setErrorMsg(null);
  }

  function moveAisle(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= aisleOrder.length) return;
    setAisleOrder((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (isChild) return;
    const trimmed = name.trim();
    if (!trimmed) return;

    setSaving(true);
    setErrorMsg(null);
    try {
      await upsertShoppingStore(supabase, session, {
        id: editingId ?? undefined,
        name: trimmed,
        aisleOrder,
        isDefault,
        sortOrder:
          editingId !== null
            ? (stores.find((s) => s.id === editingId)?.sortOrder ?? stores.length)
            : stores.length,
      });
      startNew();
      await onSaved();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Markt konnte nicht gespeichert werden."
      );
    } finally {
      setSaving(false);
    }
  }

  if (isChild) {
    return (
      <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 text-sm text-neutral-600">
        Märkte und Gang-Reihenfolgen können nur von Eltern bearbeitet werden.
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 p-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold tracking-tight">
            Märkte & Gang-Reihenfolge
          </h2>
          <p className="text-xs text-neutral-500">
            Legt für jeden Laden die Reihenfolge fest, in der ihr durch die Gänge geht.
          </p>
        </div>
        {editingId && (
          <button
            type="button"
            onClick={startNew}
            className="rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-medium hover:bg-neutral-100"
          >
            + Neuer Markt
          </button>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {errorMsg}
        </div>
      )}

      {/* Vorhandene Märkte */}
      {sortedStores.length > 0 && (
        <div className="flex flex-col gap-2">
          {sortedStores.map((store) => (
            <div
              key={store.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-white px-3 py-2.5"
            >
              <div className="flex flex-col">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-neutral-900">
                    {store.name}
                  </span>
                  {store.isDefault && (
                    <span className="rounded-full bg-neutral-900 px-2 py-0.5 text-[10px] font-medium text-white">
                      Standard
                    </span>
                  )}
                </div>
                <span className="text-xs text-neutral-500">
                  {store.aisleOrder.map((a) => AISLE_LABELS_DE[a]).join(" → ")}
                </span>
              </div>
              <button
                type="button"
                onClick={() => startEdit(store)}
                className="rounded-lg border border-neutral-300 px-3 py-1 text-xs font-medium hover:bg-neutral-100"
              >
                Bearbeiten
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Formular: Markt anlegen / bearbeiten */}
      <form
        onSubmit={handleSave}
        className="flex flex-col gap-4 rounded-xl border border-neutral-200 bg-white p-4 shadow-sm"
      >
        <h3 className="text-sm font-semibold">
          {editingId ? "Markt bearbeiten" : "Neuen Markt anlegen"}
        </h3>

        <div className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            placeholder="z. B. Rewe, Aldi, Lidl…"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            className="min-w-[180px] flex-1 rounded-lg border border-neutral-300 px-3 py-2 text-sm"
          />
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
              className="h-4 w-4 rounded border-neutral-300"
            />
            Als Standard nutzen
          </label>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
            Reihenfolge der Gänge
          </span>
          <ul className="flex flex-col gap-1.5">
            {aisleOrder.map((aisle, idx) => (
              <li
                key={aisle}
                className="flex items-center justify-between gap-2 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2"
              >
                <span className="text-sm font-medium text-neutral-800">
                  {idx + 1}. {AISLE_LABELS_DE[aisle]}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveAisle(idx, -1)}
                    className="rounded border border-neutral-300 bg-white px-2 py-0.5 text-xs hover:bg-neutral-100 disabled:opacity-30"
                    aria-label={`${AISLE_LABELS_DE[aisle]} nach oben`}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    disabled={idx === aisleOrder.length - 1}
                    onClick={() => moveAisle(idx, 1)}
                    className="rounded border border-neutral-300 bg-white px-2 py-0.5 text-xs hover:bg-neutral-100 disabled:opacity-30"
                    aria-label={`${AISLE_LABELS_DE[aisle]} nach unten`}
                  >
                    ↓
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex justify-end gap-2">
          {editingId && (
            <button
              type="button"
              onClick={startNew}
              className="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium hover:bg-neutral-100"
            >
              Abbrechen
            </button>
          )}
          <button
            type="submit"
            disabled={saving || !name.trim()}
            className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            {saving ? "Speichert…" : "Speichern"}
          </button>
        </div>
      </form>
    </div>
  );
}