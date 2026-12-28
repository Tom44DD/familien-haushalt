"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ALLOWED_RECEIPT_MIME,
  MAX_RECEIPT_BYTES,
} from "@/lib/immoReceipt";

const CATEGORIES = [
  "Kaltmiete / WG",
  "Nebenkostenvorauszahlung",
  "Hausgeld",
  "Instandhaltung",
  "Versicherung",
  "Steuer / Buchhaltung",
  "Sonstiges",
];

const UNITS = [
  "WE 14 Gesamt",
  "WG-Zimmer 1",
  "WG-Zimmer 2",
  "Kellerabteil",
];

export function JournalEntryForm() {
  const router = useRouter();
  const [entryType, setEntryType] = useState<"Einnahme" | "Ausgabe">("Einnahme");
  const [bookingDate, setBookingDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [docRef, setDocRef] = useState("");
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [unit, setUnit] = useState(UNITS[0]);
  const [amount, setAmount] = useState("");
  const [allocatable, setAllocatable] = useState(false);
  const [status, setStatus] = useState<"Bezahlt" | "Offen">("Bezahlt");
  const [note, setNote] = useState("");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    setError(null);
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      setReceiptFile(null);
      return;
    }

    if (!ALLOWED_RECEIPT_MIME.has(file.type)) {
      setError("Nur PDF, JPG, PNG oder WEBP sind als Beleg erlaubt.");
      e.target.value = "";
      setReceiptFile(null);
      return;
    }

    if (file.size <= 0 || file.size > MAX_RECEIPT_BYTES) {
      setError("Beleg darf maximal 10 MB groß sein.");
      e.target.value = "";
      setReceiptFile(null);
      return;
    }

    setReceiptFile(file);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const numericAmount = Number(amount.replace(",", "."));
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError("Bitte einen Betrag größer als 0 € eingeben.");
      return;
    }

    setSaving(true);
    try {
      const trimmedNote = note.trim();
      const payload = {
        bookingDate,
        docRef: docRef.trim() || "OHNE-BELEG",
        entryType,
        category,
        unit: unit.trim() || "WE 14 Gesamt",
        amountEur: numericAmount,
        allocatable,
        status,
        ...(trimmedNote ? { note: trimmedNote } : {}),
      };

      const res = await fetch("/api/immo/journal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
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

      const createdId = body?.id ?? body?.entry?.id ?? body?.data?.id ?? null;

      if (receiptFile) {
        if (!createdId) {
          setError(
            "Buchung wurde gespeichert, aber die ID für den Beleg-Upload fehlte. Bitte Beleg über die Buchungsliste nachladen."
          );
          router.push("/immobilien/buchungen");
          router.refresh();
          return;
        }

        const formData = new FormData();
        formData.append("file", receiptFile);

        const uploadRes = await fetch(`/api/immo/journal/${createdId}/receipt`, {
          method: "POST",
          body: formData,
        });

        if (!uploadRes.ok) {
          const uploadBody = await uploadRes.json().catch(() => ({}));
          setError(
            typeof uploadBody.error === "string"
              ? `Buchung gespeichert, Beleg-Upload fehlgeschlagen: ${uploadBody.error}`
              : `Buchung gespeichert, Beleg-Upload fehlgeschlagen (${uploadRes.status}).`
          );
          router.refresh();
          return;
        }
      }

      router.push("/immobilien/buchungen");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="grid gap-5 rounded-3xl border border-[#242E42] bg-[#111622] p-6 md:grid-cols-2"
    >
      <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-2xl border border-[#242E42] bg-[#0B0F17] p-1">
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
        <span className="text-xs text-slate-400">
          Direkt-Buchung in <code className="text-slate-200">immo.journal_entries</code>
        </span>
      </div>

      <label className="space-y-1.5 text-sm">
        <span className="font-medium text-slate-300">Buchungsdatum</span>
        <input
          type="date"
          required
          value={bookingDate}
          onChange={(e) => setBookingDate(e.target.value)}
          className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-slate-100 focus:border-amber-400 focus:outline-none"
        />
      </label>

      <label className="space-y-1.5 text-sm">
        <span className="font-medium text-slate-300">Belegnummer / Referenz</span>
        <input
          type="text"
          value={docRef}
          onChange={(e) => setDocRef(e.target.value)}
          placeholder="z. B. MIETE-2026-12 oder RE-409"
          className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-slate-100 focus:border-amber-400 focus:outline-none"
        />
      </label>

      <label className="space-y-1.5 text-sm">
        <span className="font-medium text-slate-300">Kategorie</span>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-slate-100 focus:border-amber-400 focus:outline-none"
        >
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </label>

      <label className="space-y-1.5 text-sm">
        <span className="font-medium text-slate-300">Einheit</span>
        <select
          value={unit}
          onChange={(e) => setUnit(e.target.value)}
          className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-slate-100 focus:border-amber-400 focus:outline-none"
        >
          {UNITS.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </select>
      </label>

      <label className="space-y-1.5 text-sm">
        <span className="font-medium text-slate-300">Betrag (€)</span>
        <input
          type="text"
          inputMode="decimal"
          required
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="0,00"
          className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-slate-100 tabular-nums focus:border-amber-400 focus:outline-none"
        />
      </label>

      <label className="space-y-1.5 text-sm">
        <span className="font-medium text-slate-300">Status</span>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as "Bezahlt" | "Offen")}
          className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-slate-100 focus:border-amber-400 focus:outline-none"
        >
          <option value="Bezahlt">Bezahlt</option>
          <option value="Offen">Offen</option>
        </select>
      </label>

      <label className="space-y-1.5 text-sm md:col-span-2">
        <span className="font-medium text-slate-300">Beleg / PDF (optional, max. 10 MB)</span>
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-dashed border-[#2F3A52] bg-[#0B0F17] px-4 py-3">
          <input
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
            onChange={handleFileChange}
            className="text-xs text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-amber-400 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#111622] hover:file:bg-amber-300"
          />
          {receiptFile && (
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <span className="max-w-xs truncate font-medium">{receiptFile.name}</span>
              <button
                type="button"
                onClick={() => setReceiptFile(null)}
                className="font-medium text-red-400 hover:text-red-300"
              >
                Entfernen
              </button>
            </div>
          )}
        </div>
      </label>

      <label className="space-y-1.5 text-sm md:col-span-2">
        <span className="font-medium text-slate-300">Notiz (optional)</span>
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={500}
          placeholder="z. B. Abschlag Hausverwaltung oder Mieter-Hinweis"
          className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-slate-100 focus:border-amber-400 focus:outline-none"
        />
      </label>

      <label className="md:col-span-2 flex items-center gap-2.5 text-sm text-slate-300">
        <input
          type="checkbox"
          checked={allocatable}
          onChange={(e) => setAllocatable(e.target.checked)}
          className="h-4 w-4 rounded border-[#2F3A52] accent-amber-400"
        />
        <span>Umlagefähig auf Nebenkostenabrechnung</span>
      </label>

      {error && (
        <p className="md:col-span-2 rounded-2xl border border-red-500/40 bg-red-950/50 px-4 py-2.5 text-sm text-red-300">
          {error}
        </p>
      )}

      <div className="md:col-span-2 flex items-center justify-end gap-3 pt-2">
        <button
          type="button"
          onClick={() => router.back()}
          className="rounded-xl border border-[#242E42] px-4 py-2 text-sm font-medium text-slate-300 hover:bg-[#171E2E]"
        >
          Abbrechen
        </button>
        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-amber-400 px-5 py-2 text-sm font-semibold text-[#111622] transition hover:bg-amber-300 disabled:opacity-50"
        >
          {saving
            ? receiptFile
              ? "Speichert & lädt Beleg…"
              : "Speichert…"
            : "Buchung speichern"}
        </button>
      </div>
    </form>
  );
}