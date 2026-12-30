"use client";

import { useCallback, useEffect, useState } from "react";
import type { PropertyRecord } from "@/components/immo/EconomicsClient";

export interface ValuationHistoryItem {
  id: string;
  property_id: string;
  valued_at: string;
  estimated_value_eur: number;
  source: string | null;
  note: string | null;
  created_at: string;
}

interface Props {
  property: PropertyRecord | null;
  onValuationApplied: (updatedProperty: PropertyRecord) => Promise<void> | void;
  onFeedback: (msg: string | null) => void;
}

const eur = new Intl.NumberFormat("de-DE", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
});

const deDate = new Intl.DateTimeFormat("de-DE", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

function formatDate(iso: string): string {
  const m = iso.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  return deDate.format(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

export function ValuationHistorySection({
  property,
  onValuationApplied,
  onFeedback,
}: Props) {
  const [items, setItems] = useState<ValuationHistoryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteState, setConfirmDeleteState] = useState<{
    propertyId: string | null;
    valuationId: string | null;
  }>({ propertyId: null, valuationId: null });

  const [valuedAt, setValuedAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [estimatedValueEur, setEstimatedValueEur] = useState(() =>
    property?.estimated_value_eur != null ? String(property.estimated_value_eur) : ""
  );
  const [source, setSource] = useState("Gutachten / Marktwert");
  const [note, setNote] = useState("");

  const propertyId = property?.id ?? null;

  const confirmDeleteId =
    confirmDeleteState.propertyId === propertyId
      ? confirmDeleteState.valuationId
      : null;

  const setConfirmDeleteId = (valuationId: string | null) => {
    setConfirmDeleteState({
      propertyId,
      valuationId,
    });
  };

  const loadHistory = useCallback(async (targetPropertyId: string) => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/immo/valuations?propertyId=${encodeURIComponent(targetPropertyId)}`,
        { cache: "no-store" }
      );
      if (!res.ok) return;
      const data = await res.json().catch(() => null);
      if (Array.isArray(data?.valuations)) {
        setItems(data.valuations as ValuationHistoryItem[]);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!propertyId) return;
    let active = true;
    queueMicrotask(() => {
      if (active) void loadHistory(propertyId);
    });
    return () => {
      active = false;
    };
  }, [propertyId, loadHistory]);

  async function handleCreateValuation(e: React.FormEvent) {
    e.preventDefault();
    if (!propertyId) {
      onFeedback("Bitte zuerst die Stammdaten des Objekts speichern.");
      return;
    }

    const numericValue = Number(estimatedValueEur.replace(",", "."));
    if (!Number.isFinite(numericValue) || numericValue <= 0) {
      onFeedback("Bitte einen gültigen Marktwert (> 0 EUR) eingeben.");
      return;
    }

    setSubmitting(true);
    onFeedback(null);
    try {
      const res = await fetch("/api/immo/valuations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          propertyId,
          valuedAt,
          estimatedValueEur: numericValue,
          source: source.trim() || null,
          note: note.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onFeedback(data.error ?? `Bewertung konnte nicht gespeichert werden (${res.status}).`);
        return;
      }

      setNote("");
      await loadHistory(propertyId);
      if (data.property) {
        await onValuationApplied(data.property as PropertyRecord);
      }
      onFeedback("Marktwert gespeichert und Objekt-Schätzung aktualisiert.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleApplyExisting(item: ValuationHistoryItem) {
    if (!propertyId) return;
    setBusyId(item.id);
    onFeedback(null);
    try {
      const res = await fetch(`/api/immo/valuations/${encodeURIComponent(item.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applyToProperty: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onFeedback(data.error ?? `Übernahme fehlgeschlagen (${res.status}).`);
        return;
      }
      if (data.property) {
        await onValuationApplied(data.property as PropertyRecord);
      }
      onFeedback(`Marktwert vom ${formatDate(item.valued_at)} übernommen.`);
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteValuation(id: string) {
    if (!propertyId) return;
    setBusyId(id);
    onFeedback(null);
    try {
      const res = await fetch(`/api/immo/valuations/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onFeedback(data.error ?? `Löschen fehlgeschlagen (${res.status}).`);
        return;
      }
      setConfirmDeleteId(null);
      setItems((prev) => prev.filter((item) => item.id !== id));
      if (data.property) {
        await onValuationApplied(data.property as PropertyRecord);
      }
      onFeedback("Bewertungseintrag gelöscht.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="space-y-4 rounded-3xl border border-[#242E42] bg-[#111622] p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-100">
          Marktwert-Historie &amp; Bewertungen
        </h2>
        <span className="text-xs text-slate-400 tabular-nums">
          Aktuell:{" "}
          {property?.estimated_value_eur != null
            ? eur.format(property.estimated_value_eur)
            : "—"}
        </span>
      </div>

      <form
        onSubmit={(e) => void handleCreateValuation(e)}
        className="grid gap-3 rounded-2xl border border-[#242E42] bg-[#0B0F17] p-4 sm:grid-cols-2 lg:grid-cols-5"
      >
        <label className="space-y-1 text-xs text-slate-300">
          <span>Stichtag</span>
          <input
            type="date"
            value={valuedAt}
            onChange={(e) => setValuedAt(e.target.value)}
            required
            className="w-full rounded-xl border border-[#242E42] bg-[#111622] px-3 py-2 text-sm text-slate-100"
          />
        </label>
        <label className="space-y-1 text-xs text-slate-300">
          <span>Marktwert (EUR)</span>
          <input
            type="number"
            min={1}
            step="100"
            value={estimatedValueEur}
            onChange={(e) => setEstimatedValueEur(e.target.value)}
            placeholder="z. B. 285000"
            required
            className="w-full rounded-xl border border-[#242E42] bg-[#111622] px-3 py-2 text-sm text-slate-100"
          />
        </label>
        <label className="space-y-1 text-xs text-slate-300">
          <span>Quelle</span>
          <input
            type="text"
            value={source}
            onChange={(e) => setSource(e.target.value)}
            placeholder="Gutachten / Portal"
            className="w-full rounded-xl border border-[#242E42] bg-[#111622] px-3 py-2 text-sm text-slate-100"
          />
        </label>
        <label className="space-y-1 text-xs text-slate-300">
          <span>Notiz</span>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional"
            className="w-full rounded-xl border border-[#242E42] bg-[#111622] px-3 py-2 text-sm text-slate-100"
          />
        </label>
        <div className="flex items-end">
          <button
            type="submit"
            disabled={submitting || !propertyId}
            className="w-full rounded-xl bg-amber-400 px-4 py-2 text-sm font-semibold text-[#111622] transition hover:bg-amber-300 disabled:opacity-50"
          >
            {submitting ? "Speichert…" : "Bewertung erfassen"}
          </button>
        </div>
      </form>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs tabular-nums">
          <thead className="border-b border-[#242E42] text-slate-400">
            <tr>
              <th className="py-2 pr-4">Datum</th>
              <th className="py-2 pr-4">Marktwert</th>
              <th className="py-2 pr-4">Quelle</th>
              <th className="py-2 pr-4">Notiz</th>
              <th className="py-2 text-right">Aktionen</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1D2536] text-slate-200">
            {loading ? (
              <tr>
                <td colSpan={5} className="py-6 text-center text-slate-400">
                  Lade Bewertungen…
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-6 text-center text-slate-400">
                  Noch keine Bewertungen erfasst.
                </td>
              </tr>
            ) : (
              items.map((item) => {
                const isBusy = busyId === item.id;
                const isConfirming = confirmDeleteId === item.id;
                return (
                  <tr key={item.id}>
                    <td className="py-2.5 pr-4 whitespace-nowrap">
                      {formatDate(item.valued_at)}
                    </td>
                    <td className="py-2.5 pr-4 font-semibold text-emerald-300 whitespace-nowrap">
                      {eur.format(item.estimated_value_eur)}
                    </td>
                    <td className="py-2.5 pr-4 text-slate-300">{item.source ?? "—"}</td>
                    <td className="py-2.5 pr-4 text-slate-400">{item.note ?? "—"}</td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      {isConfirming ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDeleteValuation(item.id)}
                            className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-500 disabled:opacity-50"
                          >
                            Löschen
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-lg border border-[#242E42] px-2 py-1 text-xs text-slate-300"
                          >
                            Abbruch
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleApplyExisting(item)}
                            className="rounded-lg border border-[#242E42] bg-[#171E2E] px-2.5 py-1 text-xs text-amber-200 hover:border-amber-400/50 disabled:opacity-50"
                          >
                            Übernehmen
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(item.id)}
                            className="rounded-lg border border-red-500/35 px-2.5 py-1 text-xs text-red-300 hover:bg-red-950/60 disabled:opacity-50"
                          >
                            Entfernen
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}