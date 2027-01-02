"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  addCheeseToShoppingList,
  deleteCheeseEntry,
  fetchCheeseEntries,
  upsertCheeseEntry,
} from "@/lib/cheeseDb";
import type { LinkedMemberSession } from "@/lib/householdDb";
import {
  MILK_TYPE_LABELS,
  RATING_LABELS,
  type CheeseEntry,
  type CheeseRating,
  type MilkType,
  type ScannedCheeseLabel,
} from "@/types/cheese";

type FilterKey = "all" | "repeat" | CheeseRating;

interface CheeseTrackerViewProps {
  supabase: SupabaseClient;
  session: LinkedMemberSession;
  memberLabel?: string;
  onShoppingUpdated?: () => void | Promise<void>;
}

function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function CheeseTrackerView({
  supabase,
  session,
  memberLabel,
  onShoppingUpdated,
}: CheeseTrackerViewProps) {
  const [entries, setEntries] = useState<CheeseEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [filter, setFilter] = useState<FilterKey>("all");
  const [search, setSearch] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [milkType, setMilkType] = useState<MilkType>("cow");
  const [cheeseType, setCheeseType] = useState("");
  const [origin, setOrigin] = useState("");
  const [rating, setRating] = useState<CheeseRating>("good");
  const [wouldRepeat, setWouldRepeat] = useState(true);
  const [notes, setNotes] = useState("");
  const [tastedAt, setTastedAt] = useState(todayIsoDate);

  const [armedDeleteId, setArmedDeleteId] = useState<string | null>(null);

  const loadEntries = useCallback(async () => {
    try {
      const data = await fetchCheeseEntries(supabase);
      setEntries(data);
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Käse-Einträge konnten nicht geladen werden."
      );
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    void loadEntries();
  }, [loadEntries]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((entry) => {
      if (filter === "repeat" && !entry.wouldRepeat) return false;
      if (
        (filter === "good" || filter === "ok" || filter === "bad") &&
        entry.rating !== filter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        entry.name.toLowerCase().includes(q) ||
        (entry.cheeseType ?? "").toLowerCase().includes(q) ||
        (entry.origin ?? "").toLowerCase().includes(q) ||
        (entry.notes ?? "").toLowerCase().includes(q)
      );
    });
  }, [entries, filter, search]);

  function resetForm() {
    setEditingId(null);
    setName("");
    setMilkType("cow");
    setCheeseType("");
    setOrigin("");
    setRating("good");
    setWouldRepeat(true);
    setNotes("");
    setTastedAt(todayIsoDate());
  }

  function startEdit(entry: CheeseEntry) {
    setArmedDeleteId(null);
    setEditingId(entry.id);
    setName(entry.name);
    setMilkType(entry.milkType);
    setCheeseType(entry.cheeseType ?? "");
    setOrigin(entry.origin ?? "");
    setRating(entry.rating);
    setWouldRepeat(entry.wouldRepeat);
    setNotes(entry.notes ?? "");
    setTastedAt(entry.tastedAt);
    setStatusMsg(null);
    setErrorMsg(null);
  }

  async function handleScanLabel(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setScanning(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const formData = new FormData();
      formData.append("image", file);

      const res = await fetch("/api/cheese/scan-label", {
        method: "POST",
        body: formData,
      });

      const data = (await res.json()) as ScannedCheeseLabel & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || "Etiketten-Scan fehlgeschlagen.");
      }

      if (data.name) setName(data.name);
      if (data.milkType) setMilkType(data.milkType);
      if (data.cheeseType) setCheeseType(data.cheeseType);
      if (data.origin) setOrigin(data.origin);
      if (data.notes) {
        setNotes((prev) =>
          prev.trim() ? `${prev.trim()} · ${data.notes}` : (data.notes ?? "")
        );
      }
      setStatusMsg(
        "Etikett erkannt – Felder bitte kurz prüfen und speichern."
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Etiketten-Scan fehlgeschlagen."
      );
    } finally {
      setScanning(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;

    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const wasEditing = Boolean(editingId);
      const saved = await upsertCheeseEntry(supabase, session, {
        id: editingId ?? undefined,
        name: name.trim(),
        milkType,
        cheeseType: cheeseType.trim() || null,
        origin: origin.trim() || null,
        rating,
        wouldRepeat,
        notes: notes.trim() || null,
        tastedAt,
      });
      resetForm();
      setStatusMsg(
        wasEditing
          ? `„${saved.name}“ aktualisiert.`
          : `„${saved.name}“ gespeichert.`
      );
      await loadEntries();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Speichern fehlgeschlagen."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(entry: CheeseEntry) {
    if (armedDeleteId !== entry.id) {
      setArmedDeleteId(entry.id);
      return;
    }

    const confirmed = window.confirm(
      `Käse-Eintrag „${entry.name}“ wirklich endgültig löschen?`
    );
    setArmedDeleteId(null);
    if (!confirmed) return;

    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await deleteCheeseEntry(supabase, entry.id);
      if (editingId === entry.id) resetForm();
      setStatusMsg(`„${entry.name}“ gelöscht.`);
      await loadEntries();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Löschen fehlgeschlagen."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleAddToShopping(entry: CheeseEntry) {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const mode = await addCheeseToShoppingList(supabase, session, entry);
      setStatusMsg(
        mode === "incremented"
          ? `Menge für „${entry.name}“ auf der Einkaufsliste um 1 Packung erhöht.`
          : `„${entry.name}“ (1 Packung) auf die Einkaufsliste gesetzt.`
      );
      await onShoppingUpdated?.();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Konnte nicht auf die Einkaufsliste gesetzt werden."
      );
    } finally {
      setBusy(false);
    }
  }

  const isChild = session.role === "child";

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-100">
            Käse-Tracker
          </h1>
          <p className="text-xs text-slate-400">
            Couch-Verkostungen festhalten, Etiketten scannen und Favoriten
            direkt auf die Einkaufsliste legen.
          </p>
        </div>
        <span className="rounded-full border border-slate-700 bg-slate-950 px-3 py-1 text-xs text-slate-300">
          Profil:{" "}
          <strong className={isChild ? "text-pink-300" : "text-emerald-300"}>
            {memberLabel || session.memberId}
          </strong>
        </span>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/50 px-4 py-2.5 text-sm text-rose-200">
          {errorMsg}
        </div>
      )}

      {statusMsg && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-4 py-2.5 text-sm text-emerald-200">
          {statusMsg}
        </div>
      )}

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-950/60 p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-100">
            {editingId ? "Käse bearbeiten" : "Neuen Käse erfassen"}
          </h2>

          <div className="flex items-center gap-2">
            <label className="cursor-pointer rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25">
              {scanning ? "Etikett wird gelesen…" : "Etikett fotografieren"}
              <input
                type="file"
                accept="image/*"
                capture="environment"
                disabled={scanning || busy}
                onChange={(e) => void handleScanLabel(e)}
                className="hidden"
              />
            </label>

            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
              >
                Abbrechen
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
          <input
            type="text"
            required
            placeholder="Käsenamen (z. B. Comté 18 Monate, Brillat-Savarin)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 sm:col-span-6"
          />
          <select
            aria-label="Milchsorte"
            value={milkType}
            onChange={(e) => setMilkType(e.target.value as MilkType)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-sm text-slate-100 sm:col-span-3"
          >
            {Object.entries(MILK_TYPE_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
          <input
            type="date"
            aria-label="Verkostet am"
            value={tastedAt}
            onChange={(e) => setTastedAt(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-sm text-slate-100 sm:col-span-3"
          />
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
          <input
            type="text"
            placeholder="Sorte / Typ (z. B. Hartkäse, Weichkäse)"
            value={cheeseType}
            onChange={(e) => setCheeseType(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 sm:col-span-4"
          />
          <input
            type="text"
            placeholder="Herkunft (z. B. Frankreich, Schweiz)"
            value={origin}
            onChange={(e) => setOrigin(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 sm:col-span-4"
          />
          <select
            aria-label="Bewertung"
            value={rating}
            onChange={(e) => setRating(e.target.value as CheeseRating)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-sm text-slate-100 sm:col-span-4"
          >
            {Object.entries(RATING_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                Bewertung: {label}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
          <input
            type="text"
            placeholder="Notizen (z. B. nussig, Fett i. Tr., zu mild)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 sm:col-span-8"
          />
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-slate-200 sm:col-span-4">
            <input
              type="checkbox"
              checked={wouldRepeat}
              onChange={(e) => setWouldRepeat(e.target.checked)}
              className="h-4 w-4 accent-emerald-500"
            />
            Wieder kaufen
          </label>
        </div>

        <button
          type="submit"
          disabled={busy || scanning || !name.trim()}
          className="w-fit rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-emerald-400 disabled:opacity-45"
        >
          {editingId ? "Änderungen speichern" : "Käse speichern"}
        </button>
      </form>

      <section className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["all", "Alle"],
              ["repeat", "Wieder kaufen"],
              ["good", "Gut"],
              ["ok", "Geht so"],
              ["bad", "Nicht gut"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                filter === key
                  ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                  : "border-slate-800 bg-slate-950 text-slate-300 hover:bg-slate-800"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <input
          type="search"
          placeholder="Suchen…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 placeholder:text-slate-500 sm:w-56"
        />
      </section>

      {loading ? (
        <p className="text-sm text-slate-400">Käse-Liste wird geladen…</p>
      ) : filteredEntries.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-sm text-slate-400">
          Keine passenden Käse-Einträge gefunden.
        </div>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {filteredEntries.map((entry) => {
            const isArmed = armedDeleteId === entry.id;
            const ratingBadge =
              entry.rating === "good"
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                : entry.rating === "bad"
                  ? "border-rose-500/40 bg-rose-500/15 text-rose-200"
                  : "border-amber-500/40 bg-amber-500/15 text-amber-200";

            return (
              <li
                key={entry.id}
                className="flex flex-col gap-2.5 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-semibold text-slate-100">
                      {entry.name}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${ratingBadge}`}
                    >
                      {RATING_LABELS[entry.rating]}
                    </span>
                    {entry.wouldRepeat && (
                      <span className="rounded-full border border-pink-400/45 bg-pink-500/15 px-2 py-0.5 text-[11px] font-medium text-pink-200">
                        Wieder kaufen
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-400">
                    {entry.tastedAt} · {MILK_TYPE_LABELS[entry.milkType]}
                    {entry.cheeseType ? ` · ${entry.cheeseType}` : ""}
                    {entry.origin ? ` · ${entry.origin}` : ""}
                  </p>
                  {entry.notes && (
                    <p className="text-sm text-slate-300">{entry.notes}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleAddToShopping(entry)}
                    className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-medium text-slate-950 hover:bg-emerald-400 disabled:opacity-45"
                  >
                    Auf Einkaufsliste
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => startEdit(entry)}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
                  >
                    Bearbeiten
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDelete(entry)}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                      isArmed
                        ? "border-rose-400 bg-rose-500/25 font-medium text-rose-100"
                        : "border-slate-700 bg-slate-900 text-slate-300 hover:bg-rose-950/60 hover:text-rose-200"
                    }`}
                  >
                    {isArmed ? "Wirklich löschen?" : "Löschen"}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}