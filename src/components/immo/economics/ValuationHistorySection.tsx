"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { PropertyRecord } from "../EconomicsClient";

export interface ValuationRecord {
  id: string;
  property_id: string;
  valued_at: string;
  estimated_value_eur: number | string;
  source: string;
  improvement_note: string | null;
  created_at: string;
}

interface Props {
  property: PropertyRecord | null;
  onValuationApplied: (updatedProperty: PropertyRecord) => Promise<void>;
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

function formatGermanDate(iso: string): string {
  const m = iso.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  return deDate.format(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

function toNum(v: number | string | null | undefined): number {
  const n = Number(String(v ?? 0).replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}

export function ValuationHistorySection({
  property,
  onValuationApplied,
  onFeedback,
}: Props) {
  const propertyId = property?.id ?? null;

  const [valuations, setValuations] = useState<ValuationRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [valuedAt, setValuedAt] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [estimatedValue, setEstimatedValue] = useState(() =>
    property?.estimated_value_eur != null ? String(property.estimated_value_eur) : ""
  );
  const [source, setSource] = useState("manuell");
  const [improvementNote, setImprovementNote] = useState("");

  const fetchValuations = useCallback(async (targetPropertyId: string) => {
    const res = await fetch(
      `/api/immo/valuations?propertyId=${encodeURIComponent(targetPropertyId)}`,
      { cache: "no-store" }
    );
    if (!res.ok) return [] as ValuationRecord[];
    const data = await res.json().catch(() => null);
    return Array.isArray(data?.valuations)
      ? (data.valuations as ValuationRecord[])
      : [];
  }, []);

  useEffect(() => {
    setConfirmDeleteId(null);
    if (!propertyId) return;
    let active = true;
    queueMicrotask(() => {
      if (active) setLoading(true);
    });
    void fetchValuations(propertyId)
      .then((rows) => {
        if (active) setValuations(rows);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [propertyId, fetchValuations]);

  const visibleValuations = useMemo(
    () =>
      propertyId
        ? valuations.filter((v) => v.property_id === propertyId)
        : [],
    [propertyId, valuations]
  );

  const deltaSummary = useMemo(() => {
    if (visibleValuations.length === 0) return null;
    const latest = toNum(visibleValuations[0].estimated_value_eur);
    const oldest =
      toNum(visibleValuations[visibleValuations.length - 1].estimated_value_eur);
    const diff = latest - oldest;
    const pct = oldest > 0 ? (diff / oldest) * 100 : null;
    return { latest, oldest, diff, pct };
  }, [visibleValuations]);

  async function handleCreateValuation(e: React.FormEvent) {
    e.preventDefault();
    if (!property || !property.id) {
      onFeedback("Bitte zuerst das Objekt speichern, bevor ein Marktwert erfasst wird.");
      return;
    }

    const numericValue = toNum(estimatedValue);
    if (!estimatedValue.trim() || numericValue < 0) {
      onFeedback("Bitte einen gültigen Marktwert in EUR eingeben.");
      return;
    }

    setSaving(true);
    onFeedback(null);
    try {
      const res = await fetch("/api/immo/valuations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          propertyId: property.id,
          valuedAt: valuedAt || new Date().toISOString().slice(0, 10),
          estimatedValueEur: numericValue,
          source: source.trim() || "manuell",
          improvementNote: improvementNote.trim() ? improvementNote.trim() : null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.valuation) {
        onFeedback(data.error ?? "Marktwert konnte nicht gespeichert werden.");
        return;
      }

      const created = data.valuation as ValuationRecord;
      setValuations((prev) => [created, ...prev]);
      setImprovementNote("");

      const updatedProperty: PropertyRecord = {
        ...property,
        estimated_value_eur: toNum(created.estimated_value_eur),
        value_updated_at: `${created.valued_at}T00:00:00.000Z`,
      };
      await onValuationApplied(updatedProperty);
      onFeedback(
        `Marktwert ${eur.format(toNum(created.estimated_value_eur))} (${formatGermanDate(created.valued_at)}) gespeichert.`
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleApplyRecord(record: ValuationRecord) {
    if (!property || !property.id) return;
    const val = toNum(record.estimated_value_eur);
    setSaving(true);
    onFeedback(null);
    try {
      const res = await fetch("/api/immo/economics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: property.id,
          slug: property.slug,
          name: property.name,
          address: property.address,
          purchaseDate: property.purchase_date,
          purchasePriceEur: property.purchase_price_eur,
          brokerEur: property.broker_eur,
          notaryEur: property.notary_eur,
          landRegistryEur: property.land_registry_eur,
          transferTaxEur: property.transfer_tax_eur,
          initialRenovationEur: property.initial_renovation_eur,
          equityInvestedEur: property.equity_invested_eur,
          buildingSharePct: property.building_share_pct,
          afaRatePct: property.afa_rate_pct,
          estimatedValueEur: val,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onFeedback(data.error ?? "Marktwert konnte nicht übernommen werden.");
        return;
      }
      const updatedProperty: PropertyRecord = data.property ?? {
        ...property,
        estimated_value_eur: val,
        value_updated_at: `${record.valued_at}T00:00:00.000Z`,
      };
      setEstimatedValue(String(val));
      await onValuationApplied(updatedProperty);
      onFeedback(`Marktwert ${eur.format(val)} aus Historie übernommen.`);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteRecord(record: ValuationRecord) {
    if (!property || !property.id) return;
    setDeletingId(record.id);
    onFeedback(null);
    try {
      const res = await fetch(
        `/api/immo/valuations/${encodeURIComponent(record.id)}`,
        { method: "DELETE" }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onFeedback(data.error ?? "Bewertung konnte nicht gelöscht werden.");
        return;
      }

      setConfirmDeleteId((current) => (current === record.id ? null : current));
      const remaining = visibleValuations.filter((v) => v.id !== record.id);
      setValuations(remaining);

      if (remaining.length > 0) {
        const nextLatest = remaining[0];
        const nextVal = toNum(nextLatest.estimated_value_eur);
        const updatedProperty: PropertyRecord = {
          ...property,
          estimated_value_eur: nextVal,
          value_updated_at: `${nextLatest.valued_at}T00:00:00.000Z`,
        };
        setEstimatedValue(String(nextVal));
        await onValuationApplied(updatedProperty);
      }
      onFeedback("Bewertung aus der Historie entfernt.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section className="space-y-4 rounded-3xl border border-[#242E42] bg-[#111622] p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-100">
            Marktwert-Historie &amp; Optimierungen
          </h2>
          <p className="text-xs text-slate-400">
            Bewertungen inkl. Datum, Quelle und wertsteigernder Maßnahmen protokollieren.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
          {deltaSummary && visibleValuations.length >= 2 && (
            <span
              className={`rounded-full border px-2.5 py-0.5 font-medium tabular-nums ${
                deltaSummary.diff >= 0
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                  : "border-rose-500/40 bg-rose-500/10 text-rose-300"
              }`}
            >
              {deltaSummary.diff >= 0 ? "+" : ""}
              {eur.format(deltaSummary.diff)}
              {deltaSummary.pct !== null
                ? ` (${deltaSummary.diff >= 0 ? "+" : ""}${deltaSummary.pct.toFixed(1)} %)`
                : ""}
            </span>
          )}
          {property?.value_updated_at && (
            <span>Aktuell: {formatGermanDate(property.value_updated_at)}</span>
          )}
        </div>
      </div>

      <form
        onSubmit={handleCreateValuation}
        className="grid gap-3 rounded-2xl border border-[#242E42] bg-[#0B0F17] p-4 md:grid-cols-5 md:items-end"
      >
        <label className="space-y-1 text-xs text-slate-300">
          <span>Bewertungsdatum</span>
          <input
            type="date"
            value={valuedAt}
            onChange={(e) => setValuedAt(e.target.value)}
            className="w-full rounded-lg border border-[#242E42] bg-[#111622] px-2.5 py-1.5 text-slate-100 tabular-nums"
          />
        </label>
        <label className="space-y-1 text-xs text-slate-300">
          <span>Marktwert (€)</span>
          <input
            value={estimatedValue}
            onChange={(e) => setEstimatedValue(e.target.value)}
            placeholder="z. B. 265000"
            className="w-full rounded-lg border border-[#242E42] bg-[#111622] px-2.5 py-1.5 text-slate-100 tabular-nums"
          />
        </label>
        <label className="space-y-1 text-xs text-slate-300">
          <span>Quelle</span>
          <input
            value={source}
            onChange={(e) => setSource(e.target.value)}
            placeholder="Gutachten / Portal / manuell"
            className="w-full rounded-lg border border-[#242E42] bg-[#111622] px-2.5 py-1.5 text-slate-100"
          />
        </label>
        <label className="space-y-1 text-xs text-slate-300">
          <span>Optimierung / Notiz</span>
          <input
            value={improvementNote}
            onChange={(e) => setImprovementNote(e.target.value)}
            placeholder="z. B. Bad erneuert, WG-Ausbau"
            className="w-full rounded-lg border border-[#242E42] bg-[#111622] px-2.5 py-1.5 text-slate-100"
          />
        </label>
        <button
          type="submit"
          disabled={saving || !propertyId}
          className="rounded-lg bg-amber-400 px-3 py-2 text-xs font-semibold text-[#111622] hover:bg-amber-300 disabled:opacity-50"
        >
          {saving ? "Speichert…" : "Bewertung sichern"}
        </button>
      </form>

      {loading ? (
        <p className="text-xs text-slate-400">Lade Marktwert-Historie…</p>
      ) : visibleValuations.length === 0 ? (
        <p className="text-xs text-slate-400">
          Noch keine historischen Marktwerte erfasst.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead className="border-b border-[#242E42] text-slate-400">
              <tr>
                <th className="py-2 pr-4">Datum</th>
                <th className="py-2 pr-4">Marktwert</th>
                <th className="py-2 pr-4">Quelle</th>
                <th className="py-2 pr-4">Optimierung / Notiz</th>
                <th className="py-2 text-right">Aktion</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1D2536] text-slate-200">
              {visibleValuations.map((item) => {
                const val = toNum(item.estimated_value_eur);
                const isDeleting = deletingId === item.id;
                const isConfirming = confirmDeleteId === item.id;
                return (
                  <tr key={item.id}>
                    <td className="py-2 pr-4 whitespace-nowrap">
                      {formatGermanDate(item.valued_at)}
                    </td>
                    <td className="py-2 pr-4 font-semibold text-emerald-300 whitespace-nowrap">
                      {eur.format(val)}
                    </td>
                    <td className="py-2 pr-4 text-slate-400">{item.source}</td>
                    <td className="py-2 pr-4 text-slate-300">
                      {item.improvement_note ?? "—"}
                    </td>
                    <td className="py-2 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={saving || isDeleting}
                          onClick={() => void handleApplyRecord(item)}
                          className="rounded-lg border border-[#242E42] px-2.5 py-1 text-slate-200 hover:bg-[#171E2E] disabled:opacity-50"
                        >
                          Übernehmen
                        </button>
                        {isConfirming ? (
                          <>
                            <button
                              type="button"
                              disabled={saving || isDeleting}
                              onClick={() => void handleDeleteRecord(item)}
                              className="rounded-lg border border-red-500/60 bg-red-950/70 px-2.5 py-1 font-medium text-red-200 hover:bg-red-900/70 disabled:opacity-50"
                            >
                              {isDeleting ? "Löscht…" : "Wirklich löschen"}
                            </button>
                            <button
                              type="button"
                              disabled={saving || isDeleting}
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-lg border border-[#242E42] px-2.5 py-1 text-slate-300 hover:bg-[#171E2E] disabled:opacity-50"
                            >
                              Abbrechen
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={saving || isDeleting}
                            onClick={() => setConfirmDeleteId(item.id)}
                            className="rounded-lg border border-red-500/35 px-2.5 py-1 text-red-300 hover:bg-red-950/60 disabled:opacity-50"
                          >
                            Löschen
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}