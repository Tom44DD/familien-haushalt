"use client";

import { useState } from "react";

const CATEGORIES = [
  "Kaltmiete / WG",
  "Nebenkostenvorauszahlung",
  "Hausgeld",
  "Instandhaltung",
  "Versicherung",
  "Notarkosten",
  "Grundbuchkosten",
  "Steuern",
  "Verwaltung / Buchhaltung",
  "Sonstiges",
];

const UNITS = [
  "WE 14 Gesamt",
  "WG-Zimmer 1",
  "WG-Zimmer 2",
  "Kellerabteil",
];

export interface EditableJournalEntry {
  id: string;
  booking_date: string;
  doc_ref: string;
  entry_type?: "Einnahme" | "Ausgabe";
  income_eur: number;
  expense_eur: number;
  category: string;
  unit: string;
  allocatable: boolean;
  retained_by_management?: boolean;
  status: "Bezahlt" | "Offen";
  note: string | null;
}

function parseMoneyInput(raw: string): number {
  const cleaned = raw
    .replace(/\s*(EUR|€)\s*/gi, "")
    .replace(/\./g, "")
    .replace(",", ".")
    .trim();
  return Number(cleaned);
}

function JournalEditModalForm({
  entry,
  onClose,
  onSaved,
  onDeleted,
}: {
  entry: EditableJournalEntry;
  onClose: () => void;
  onSaved: (updated: EditableJournalEntry) => void;
  onDeleted: (id: string) => void;
}) {
  const initialType: "Einnahme" | "Ausgabe" =
    entry.entry_type ?? (Number(entry.income_eur) > 0 ? "Einnahme" : "Ausgabe");
  const initialAmount =
    initialType === "Einnahme"
      ? Number(entry.income_eur)
      : Number(entry.expense_eur);

  const [entryType, setEntryType] = useState<"Einnahme" | "Ausgabe">(initialType);
  const [bookingDate, setBookingDate] = useState(entry.booking_date.slice(0, 10));
  const [docRef, setDocRef] = useState(entry.doc_ref);
  const [category, setCategory] = useState(
    CATEGORIES.includes(entry.category) ? entry.category : "Sonstiges"
  );
  const [unit, setUnit] = useState(
    UNITS.includes(entry.unit) ? entry.unit : UNITS[0]
  );
  const [amount, setAmount] = useState(
    initialAmount > 0 ? initialAmount.toFixed(2).replace(".", ",") : ""
  );
  const [allocatable, setAllocatable] = useState(Boolean(entry.allocatable));
  const [retainedByManagement, setRetainedByManagement] = useState(
    Boolean(entry.retained_by_management)
  );
  const [status, setStatus] = useState<"Bezahlt" | "Offen">(entry.status);
  const [note, setNote] = useState(entry.note ?? "");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const numericAmount = parseMoneyInput(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError("Bitte einen Betrag größer als 0 € eingeben.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/immo/journal/${entry.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingDate,
          docRef: docRef.trim() || "OHNE-BELEG",
          entryType,
          category,
          unit,
          amountEur: numericAmount,
          allocatable,
          retainedByManagement,
          status,
          note: note.trim() ? note.trim() : null,
        }),
      });

      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(
          typeof body.error === "string"
            ? body.error
            : `Speichern fehlgeschlagen (${res.status}).`
        );
        return;
      }

      const nextRetained =
        typeof body.retained_by_management === "boolean"
          ? body.retained_by_management
          : retainedByManagement;

      onSaved({
        ...entry,
        ...body,
        booking_date: String(body.booking_date ?? bookingDate).slice(0, 10),
        income_eur: Number(
          body.income_eur ?? (entryType === "Einnahme" ? numericAmount : 0)
        ),
        expense_eur: Number(
          body.expense_eur ?? (entryType === "Ausgabe" ? numericAmount : 0)
        ),
        retained_by_management: nextRetained,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    setError(null);
    setDeleting(true);
    try {
      const res = await fetch(`/api/immo/journal/${entry.id}`, {
        method: "DELETE",
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(
          typeof body.error === "string"
            ? body.error
            : `Löschen fehlgeschlagen (${res.status}).`
        );
        return;
      }
      onDeleted(entry.id);
      onClose();
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-xl rounded-3xl border border-[#242E42] bg-[#111622] p-6 text-slate-100 shadow-2xl">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Position bearbeiten</h2>
            <p className="text-xs text-slate-400">
              Änderungen werden direkt in{" "}
              <code className="text-slate-200">immo.journal_entries</code>{" "}
              gespeichert.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#242E42] px-2.5 py-1 text-xs text-slate-300 hover:bg-[#171E2E]"
          >
            Schließen
          </button>
        </div>

        <form onSubmit={handleSave} className="grid gap-4 md:grid-cols-2">
          <div className="inline-flex w-fit rounded-2xl border border-[#242E42] bg-[#0B0F17] p-1 md:col-span-2">
            {(["Einnahme", "Ausgabe"] as const).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setEntryType(type)}
                className={`rounded-xl px-4 py-1.5 text-sm font-semibold transition ${
                  entryType === type
                    ? type === "Einnahme"
                      ? "bg-emerald-500/20 text-emerald-300"
                      : "bg-red-500/20 text-red-300"
                    : "text-slate-400 hover:text-slate-100"
                }`}
              >
                {type}
              </button>
            ))}
          </div>

          <label className="space-y-1 text-xs">
            <span className="font-medium text-slate-300">Buchungsdatum</span>
            <input
              type="date"
              required
              value={bookingDate}
              onChange={(e) => setBookingDate(e.target.value)}
              className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-sm text-slate-100"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-medium text-slate-300">
              Belegnummer / Referenz
            </span>
            <input
              type="text"
              required
              value={docRef}
              onChange={(e) => setDocRef(e.target.value)}
              className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-sm text-slate-100"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-medium text-slate-300">Kategorie</span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-sm text-slate-100"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-medium text-slate-300">Einheit</span>
            <select
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-sm text-slate-100"
            >
              {UNITS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-medium text-slate-300">Betrag (€)</span>
            <input
              type="text"
              inputMode="decimal"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 tabular-nums"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-medium text-slate-300">Status</span>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as "Bezahlt" | "Offen")}
              className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-sm text-slate-100"
            >
              <option value="Bezahlt">Bezahlt</option>
              <option value="Offen">Offen</option>
            </select>
          </label>

          <label className="space-y-1 text-xs md:col-span-2">
            <span className="font-medium text-slate-300">Notiz</span>
            <input
              type="text"
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-sm text-slate-100"
            />
          </label>

          <div className="space-y-2 md:col-span-2">
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={allocatable}
                onChange={(e) => setAllocatable(e.target.checked)}
                className="h-4 w-4 accent-amber-400"
              />
              <span>Umlagefähig auf Nebenkostenabrechnung</span>
            </label>

            <label className="flex items-center gap-2 text-xs text-violet-200">
              <input
                type="checkbox"
                checked={retainedByManagement}
                onChange={(e) => setRetainedByManagement(e.target.checked)}
                className="h-4 w-4 accent-violet-400"
              />
              <span>Durch Verwaltung einbehalten (Gegenrechnung, nicht im Cashflow)</span>
            </label>
          </div>

          {error && (
            <p className="rounded-xl border border-red-500/40 bg-red-950/50 px-3 py-2 text-xs text-red-300 md:col-span-2">
              {error}
            </p>
          )}

          <div className="flex items-center justify-between gap-3 pt-2 md:col-span-2">
            <button
              type="button"
              disabled={saving || deleting}
              onClick={() => void handleDelete()}
              className="rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/20 disabled:opacity-50"
            >
              {deleting ? "Löscht…" : "Position löschen"}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-[#242E42] px-4 py-2 text-xs font-medium text-slate-300 hover:bg-[#171E2E]"
              >
                Abbrechen
              </button>
              <button
                type="submit"
                disabled={saving || deleting}
                className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-semibold text-[#111622] hover:bg-amber-300 disabled:opacity-50"
              >
                {saving ? "Speichert…" : "Änderungen speichern"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

export function JournalEditModal({
  entry,
  onClose,
  onSaved,
  onDeleted,
}: {
  entry: EditableJournalEntry | null;
  onClose: () => void;
  onSaved: (updated: EditableJournalEntry) => void;
  onDeleted: (id: string) => void;
}) {
  if (!entry) return null;

  return (
    <JournalEditModalForm
      key={`${entry.id}-${entry.booking_date}-${entry.income_eur}-${entry.expense_eur}-${entry.status}-${entry.retained_by_management ? 1 : 0}`}
      entry={entry}
      onClose={onClose}
      onSaved={onSaved}
      onDeleted={onDeleted}
    />
  );
}