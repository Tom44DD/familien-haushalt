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

interface ParseDraft {
  bookingDate: string | null;
  docRef: string | null;
  entryType: "Einnahme" | "Ausgabe" | null;
  amountEur: number | null;
  category: string | null;
  allocatable: boolean | null;
  note: string | null;
  confidence?: "low" | "medium" | "high";
  source?: "text" | "vision" | "none";
}

export interface ParsedJournalSplit {
  entryType: "Einnahme" | "Ausgabe";
  category: string;
  unit: string;
  docRef?: string;
  amountEur: number;
  allocatable: boolean;
  status: "Bezahlt" | "Offen";
  note: string;
  excludeFromMonthlyContribution?: boolean;
}

const eur = new Intl.NumberFormat("de-DE", {
  style: "currency",
  currency: "EUR",
});

function parseMoneyInput(raw: string): number {
  const cleaned = raw
    .replace(/\s*(EUR|€)\s*/gi, "")
    .replace(/\./g, "")
    .replace(",", ".")
    .trim();
  return Number(cleaned);
}

function mapCategory(rawCategory: string | null): string | null {
  if (!rawCategory) return null;
  const normalized = rawCategory.trim().toLowerCase();
  const exact = CATEGORIES.find((c) => c.toLowerCase() === normalized);
  if (exact) return exact;

  if (normalized.includes("miete") || normalized.includes("wg")) return "Kaltmiete / WG";
  if (normalized.includes("nebenkosten")) return "Nebenkostenvorauszahlung";
  if (normalized.includes("hausgeld") || normalized.includes("weg")) return "Hausgeld";
  if (
    normalized.includes("instand") ||
    normalized.includes("reparatur") ||
    normalized.includes("handwerk")
  ) {
    return "Instandhaltung";
  }
  if (normalized.includes("versicher")) return "Versicherung";
  if (normalized.includes("notar")) return "Notarkosten";
  if (
    normalized.includes("grundbuch") ||
    normalized.includes("justiz") ||
    normalized.includes("gericht")
  ) {
    return "Grundbuchkosten";
  }
  if (
    normalized.includes("steuerberater") ||
    normalized.includes("verwalter") ||
    normalized.includes("verwaltung") ||
    normalized.includes("buchhalt")
  ) {
    return "Verwaltung / Buchhaltung";
  }
  if (
    normalized.includes("grunderwerb") ||
    normalized.includes("grundsteuer") ||
    normalized.includes("finanzamt") ||
    normalized.includes("steuer")
  ) {
    return "Steuern";
  }
  return "Sonstiges";
}

function isPlaceholderMonthRef(ref: string): boolean {
  return /^(august|januar|februar|m[aä]rz|april|mai|juni|juli|september|oktober|november|dezember)(-\d+)?$/i.test(
    ref.trim()
  );
}

function unitCode(unit: string): string {
  switch (unit) {
    case "WG-Zimmer 1":
      return "Z1";
    case "WG-Zimmer 2":
      return "Z2";
    case "Kellerabteil":
      return "KELLER";
    default:
      return "WE14";
  }
}

function extractSplitSuffix(ownRef: string, baseRef: string): string | null {
  const trimmed = ownRef.trim();
  if (!trimmed || isPlaceholderMonthRef(trimmed)) return null;

  const knownSuffix = trimmed.match(
    /-(Z1|Z2|KELLER|WE14|MIETE|NK|VERW|WEG|PUFFER|STROM|INTERNET)$/i
  );
  if (knownSuffix) return knownSuffix[1].toUpperCase();

  const normalizedBase = baseRef.trim();
  if (normalizedBase && trimmed.toUpperCase().startsWith(normalizedBase.toUpperCase())) {
    const rest = trimmed.slice(normalizedBase.length).replace(/^[-_]+/, "");
    if (rest && !/^\d{4}-\d{2}/.test(rest)) return rest.toUpperCase();
  }

  return null;
}

function buildSplitDocRef(
  split: ParsedJournalSplit,
  index: number,
  extractedDocRef: string,
  bookingDate: string,
  fileName?: string
): string {
  const manualRef = extractedDocRef.trim();
  const ownRef = split.docRef?.trim() ?? "";

  let baseRef = "";
  if (manualRef && !isPlaceholderMonthRef(manualRef)) {
    const abrMatch = manualRef.match(/^(ABR-\d{4}-\d{2})/i);
    baseRef = abrMatch ? abrMatch[1].toUpperCase() : manualRef;
  } else if (ownRef && !isPlaceholderMonthRef(ownRef)) {
    const abrMatch = ownRef.match(/^(ABR-\d{4}-\d{2})/i);
    baseRef = abrMatch ? abrMatch[1].toUpperCase() : ownRef;
  } else {
    const fileMatch = fileName?.match(
      /(?:Monatsabrechnung|Abrechnung)[-_ ]?(0[1-9]|1[0-2])[-_](2\d)\b/i
    );
    baseRef = fileMatch
      ? `ABR-20${fileMatch[2]}-${fileMatch[1]}`
      : `ABR-${bookingDate.slice(0, 7)}`;
  }

  const uCode = unitCode(split.unit || "WE 14 Gesamt");
  const suffix = extractSplitSuffix(ownRef, baseRef);
  if (suffix) {
    return suffix.startsWith(`${uCode}-`) || suffix === uCode
      ? `${baseRef}-${suffix}`
      : `${baseRef}-${uCode}-${suffix}`;
  }
  return `${baseRef}-${uCode}-${index + 1}`;
}

function mergeSplitNote(baseNote: string, userNote: string, marker: string): string {
  const cleanUser = userNote.trim();
  const combined =
    cleanUser && !baseNote.toLowerCase().includes(cleanUser.toLowerCase())
      ? `${baseNote} (${cleanUser})${marker}`
      : `${baseNote}${marker}`;
  return combined.slice(0, 500);
}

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
  const [parseMode, setParseMode] = useState<"units" | "summary">("units");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [parsing, setParsing] = useState(false);
  const [parseNotice, setParseNotice] = useState<string | null>(null);
  const [splits, setSplits] = useState<ParsedJournalSplit[]>([]);
  const [selectedSplitIndexes, setSelectedSplitIndexes] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleSplitIndex(index: number) {
    setSelectedSplitIndexes((prev) =>
      prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index]
    );
  }

  function updateSplit(index: number, patch: Partial<ParsedJournalSplit>) {
    setSplits((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item))
    );
  }

  async function runReceiptParse(
    file: File,
    overwriteExisting = false,
    modeOverride: "units" | "summary" = parseMode
  ) {
    setError(null);
    setParseNotice(null);
    setParsing(true);

    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("mode", modeOverride);

      const res = await fetch("/api/immo/receipts/parse", {
        method: "POST",
        body: fd,
      });

      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(
          typeof body.error === "string"
            ? body.error
            : `Beleg-Analyse fehlgeschlagen (${res.status}).`
        );
        return;
      }

      const parsedSplits = Array.isArray(body?.splits)
        ? (body.splits as ParsedJournalSplit[]).map((s) => ({
            ...s,
            category: mapCategory(s.category) ?? "Sonstiges",
            unit: UNITS.includes(s.unit) ? s.unit : UNITS[0],
          }))
        : [];

      setSplits(parsedSplits);
      setSelectedSplitIndexes(parsedSplits.map((_, idx) => idx));

      const draft = (body?.draft ?? null) as ParseDraft | null;
      const visionConfigured = Boolean(body?.visionConfigured);
      const visionError =
        typeof body?.visionError === "string" ? body.visionError : null;
      const extractedTextLength =
        typeof body?.extractedTextLength === "number"
          ? body.extractedTextLength
          : null;

      if (!visionConfigured && extractedTextLength === 0 && parsedSplits.length === 0) {
        setParseNotice(
          "Kein PDF-Text lesbar (Scan/Bild) – Vision ist deaktiviert, bitte Felder manuell prüfen."
        );
        return;
      }

      if (!draft && parsedSplits.length === 0) {
        setParseNotice(
          visionError
            ? `Keine Positionen erkannt (${visionError}) – bitte manuell prüfen.`
            : visionConfigured
              ? "Keine verwertbaren Felder erkannt – bitte manuell prüfen."
              : "Kein PDF-Text gefunden und Vision-Fallback ist nicht konfiguriert."
        );
        return;
      }

      if (draft) {
        if (
          draft.bookingDate &&
          (overwriteExisting || parsedSplits.length >= 2 || !bookingDate)
        ) {
          setBookingDate(draft.bookingDate);
        }
        if (
          draft.docRef &&
          !isPlaceholderMonthRef(draft.docRef) &&
          (overwriteExisting || !docRef.trim() || isPlaceholderMonthRef(docRef))
        ) {
          setDocRef(draft.docRef);
        }
        if (parsedSplits.length < 2) {
          if (draft.entryType && (overwriteExisting || !amount.trim())) {
            setEntryType(draft.entryType);
          }
          if (
            typeof draft.amountEur === "number" &&
            Number.isFinite(draft.amountEur) &&
            draft.amountEur > 0 &&
            (overwriteExisting || !amount.trim())
          ) {
            setAmount(draft.amountEur.toFixed(2).replace(".", ","));
          }
          const mappedCategory = mapCategory(draft.category);
          if (mappedCategory && (overwriteExisting || category === CATEGORIES[0])) {
            setCategory(mappedCategory);
          }
          if (typeof draft.allocatable === "boolean") {
            setAllocatable(draft.allocatable);
          }
        }
        if (draft.note && (overwriteExisting || !note.trim())) {
          setNote(draft.note);
        }
      }

      const sourceLabel =
        body?.visionUsed || draft?.source === "vision"
          ? "Vision-Fallback"
          : "PDF-Text";
      const confLabel = draft?.confidence ? ` · Konfidenz: ${draft.confidence}` : "";
      const splitInfo =
        parsedSplits.length > 0
          ? ` · ${parsedSplits.length} Split-Positionen erkannt`
          : "";
      const errSuffix = visionError ? ` · Hinweis: ${visionError}` : "";
      setParseNotice(
        `Vorschlag aus ${sourceLabel} übernommen${confLabel}${splitInfo}${errSuffix} – bitte vor dem Speichern prüfen.`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? `Beleg-Analyse fehlgeschlagen: ${err.message}`
          : "Beleg-Analyse fehlgeschlagen."
      );
    } finally {
      setParsing(false);
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    setError(null);
    setParseNotice(null);
    setSplits([]);
    setSelectedSplitIndexes([]);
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
    void runReceiptParse(file, false, parseMode);
  }

  async function uploadReceiptToEntry(entryId: string, file: File) {
    const formData = new FormData();
    formData.append("file", file);

    const uploadRes = await fetch(`/api/immo/journal/${entryId}/receipt`, {
      method: "POST",
      body: formData,
    });

    if (!uploadRes.ok) {
      const uploadBody = await uploadRes.json().catch(() => ({}));
      throw new Error(
        typeof uploadBody.error === "string"
          ? uploadBody.error
          : `Beleg-Upload fehlgeschlagen (${uploadRes.status}).`
      );
    }
  }

  async function handleSaveSplits() {
    setError(null);
    const chosen = splits.filter((_, idx) => selectedSplitIndexes.includes(idx));
    if (chosen.length === 0) {
      setError("Bitte mindestens eine Split-Position auswählen.");
      return;
    }

    setSaving(true);
    try {
      const extractedDocRef = docRef.trim();
      const createdIds: string[] = [];

      for (let i = 0; i < chosen.length; i++) {
        const s = chosen[i];
        const marker = s.excludeFromMonthlyContribution ? " [PUFFER]" : "";
        const resolvedDocRef = buildSplitDocRef(
          s,
          i,
          extractedDocRef,
          bookingDate,
          receiptFile?.name
        );

        const payload = {
          bookingDate,
          docRef: resolvedDocRef,
          entryType: s.entryType,
          category: s.category,
          unit: s.unit || "WE 14 Gesamt",
          amountEur: s.amountEur,
          allocatable: s.allocatable,
          status: s.status,
          note: mergeSplitNote(s.note, note, marker),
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
              ? `Position ${i + 1} fehlgeschlagen: ${body.error}`
              : `Position ${i + 1} fehlgeschlagen (${res.status}).`
          );
          return;
        }

        const createdId = body?.id ?? body?.entry?.id ?? body?.data?.id ?? null;
        if (createdId) createdIds.push(String(createdId));
      }

      if (receiptFile && createdIds.length > 0) {
        const results = await Promise.allSettled(
          createdIds.map((entryId) => uploadReceiptToEntry(entryId, receiptFile))
        );
        const failures = results.filter(
          (r): r is PromiseRejectedResult => r.status === "rejected"
        );
        if (failures.length > 0) {
          const firstMessage =
            failures[0].reason instanceof Error
              ? failures[0].reason.message
              : "Unbekannter Fehler";
          setError(
            `Buchungen gespeichert, Beleg-Upload bei ${failures.length} von ${createdIds.length} Position(en) fehlgeschlagen: ${firstMessage}`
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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const numericAmount = parseMoneyInput(amount);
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

        try {
          await uploadReceiptToEntry(String(createdId), receiptFile);
        } catch (uploadErr) {
          setError(
            `Buchung gespeichert, Beleg-Upload fehlgeschlagen: ${
              uploadErr instanceof Error ? uploadErr.message : "Unbekannter Fehler"
            }`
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
          placeholder="z. B. H 980/0/1-2026 oder ABR-2026-10"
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

      <div className="space-y-1.5 text-sm md:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-medium text-slate-300">
            Beleg / PDF (Auto-Ausfüllen via Text & Vision, max. 10 MB)
          </span>
          <div className="inline-flex rounded-xl border border-[#242E42] bg-[#0B0F17] p-0.5 text-xs">
            {(
              [
                ["units", "Einzeln nach Einheiten"],
                ["summary", "Kompakt"],
              ] as const
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setParseMode(m);
                  if (receiptFile) void runReceiptParse(receiptFile, true, m);
                }}
                className={`rounded-lg px-2.5 py-1 font-medium transition ${
                  parseMode === m
                    ? "bg-amber-400 text-[#111622]"
                    : "text-slate-400 hover:text-slate-100"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-dashed border-[#2F3A52] bg-[#0B0F17] px-4 py-3">
          <input
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
            onChange={handleFileChange}
            className="text-xs text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-amber-400 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#111622] hover:file:bg-amber-300"
          />
          {receiptFile && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
              <span className="max-w-xs truncate font-medium">{receiptFile.name}</span>
              <button
                type="button"
                disabled={parsing}
                onClick={() => void runReceiptParse(receiptFile, true, parseMode)}
                className="rounded-lg border border-amber-400/50 bg-amber-400/15 px-2.5 py-1 font-semibold text-amber-300 hover:bg-amber-400/25 disabled:opacity-50"
              >
                {parsing ? "Analysiert…" : "Neu auslesen"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setReceiptFile(null);
                  setParseNotice(null);
                  setSplits([]);
                  setSelectedSplitIndexes([]);
                }}
                className="font-medium text-red-400 hover:text-red-300"
              >
                Entfernen
              </button>
            </div>
          )}
        </div>
      </div>

      {parseNotice && (
        <p className="md:col-span-2 rounded-2xl border border-amber-400/40 bg-amber-400/10 px-4 py-2.5 text-xs font-medium text-amber-200">
          {parseNotice}
        </p>
      )}

      {splits.length > 0 && (
        <div className="md:col-span-2 space-y-3 rounded-2xl border border-[#242E42] bg-[#0B0F17] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Erkannte Abrechnungs-Positionen ({splits.length})
              </h3>
              <p className="text-xs text-slate-400">
                Einheit, Kategorie und Umlage pro Position prüfen und als Einzelbuchungen speichern.
              </p>
            </div>
            <button
              type="button"
              disabled={saving || parsing || selectedSplitIndexes.length === 0}
              onClick={() => void handleSaveSplits()}
              className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-semibold text-[#111622] transition hover:bg-amber-300 disabled:opacity-50"
            >
              {saving
                ? "Speichert Positionen…"
                : `Positionen als Einzelbuchungen speichern (${selectedSplitIndexes.length})`}
            </button>
          </div>

          <div className="divide-y divide-[#1D2536] rounded-xl border border-[#242E42] bg-[#111622]">
            {splits.map((s, idx) => {
              const checked = selectedSplitIndexes.includes(idx);
              const previewRef = buildSplitDocRef(
                s,
                idx,
                docRef.trim(),
                bookingDate,
                receiptFile?.name
              );
              return (
                <div
                  key={`${s.note}-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                >
                  <label className="flex min-w-0 flex-1 items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSplitIndex(idx)}
                      className="h-4 w-4 accent-amber-400"
                    />
                    <span
                      className={`rounded-md px-2 py-0.5 font-semibold ${
                        s.entryType === "Einnahme"
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "bg-red-500/20 text-red-300"
                      }`}
                    >
                      {s.entryType}
                    </span>
                    <span className="rounded bg-[#0B0F17] px-1.5 py-0.5 font-mono text-[11px] text-amber-200">
                      {previewRef}
                    </span>
                    <span className="truncate font-medium text-slate-100">
                      {s.note}
                    </span>
                    {s.excludeFromMonthlyContribution && (
                      <span className="rounded-md border border-amber-400/40 bg-amber-400/10 px-1.5 py-0.5 text-[10px] text-amber-300">
                        Puffer
                      </span>
                    )}
                  </label>

                  <div className="flex flex-wrap items-center gap-2.5 tabular-nums">
                    <select
                      value={s.unit}
                      onChange={(e) => updateSplit(idx, { unit: e.target.value })}
                      className="rounded-lg border border-[#242E42] bg-[#0B0F17] px-2 py-1 text-slate-200"
                    >
                      {UNITS.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                    <select
                      value={s.category}
                      onChange={(e) => updateSplit(idx, { category: e.target.value })}
                      className="rounded-lg border border-[#242E42] bg-[#0B0F17] px-2 py-1 text-slate-200"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <label className="flex items-center gap-1 text-slate-300">
                      <input
                        type="checkbox"
                        checked={s.allocatable}
                        onChange={(e) =>
                          updateSplit(idx, { allocatable: e.target.checked })
                        }
                        className="accent-amber-400"
                      />
                      <span>Umlage</span>
                    </label>
                    <span
                      className={`font-semibold ${
                        s.entryType === "Einnahme"
                          ? "text-emerald-400"
                          : "text-red-400"
                      }`}
                    >
                      {s.entryType === "Einnahme" ? "+" : "-"}
                      {eur.format(s.amountEur)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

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
          disabled={saving || parsing}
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