"use client";

import { useState } from "react";
import type { PropertyRecord } from "../EconomicsClient";

interface Props {
  property: PropertyRecord | null;
  feedback: string | null;
  onSaved: (saved: PropertyRecord) => Promise<void>;
  onFeedback: (msg: string | null) => void;
}

function num(v: string, fallback = 0): number {
  const n = Number(v.replace(",", "."));
  return Number.isFinite(n) ? Math.max(0, n) : fallback;
}

export function PropertyMasterForm({ property, feedback, onSaved, onFeedback }: Props) {
  const [name, setName] = useState(property?.name ?? "WE 14 – Warthaer Str. 14");
  const [address, setAddress] = useState(property?.address ?? "Warthaer Str. 14, Dresden");
  const [purchaseDate, setPurchaseDate] = useState(property?.purchase_date ?? "2026-08-01");
  const [purchasePrice, setPurchasePrice] = useState(String(property?.purchase_price_eur ?? 0));
  const [furniture, setFurniture] = useState(String(property?.furniture_eur ?? 0));
  const [broker, setBroker] = useState(String(property?.broker_eur ?? 0));
  const [notary, setNotary] = useState(String(property?.notary_eur ?? 0));
  const [landRegistry, setLandRegistry] = useState(String(property?.land_registry_eur ?? 0));
  const [transferTax, setTransferTax] = useState(String(property?.transfer_tax_eur ?? 0));
  const [renovation, setRenovation] = useState(String(property?.initial_renovation_eur ?? 0));
  const [equity, setEquity] = useState(String(property?.equity_invested_eur ?? 0));
  const [buildingShare, setBuildingShare] = useState(String(property?.building_share_pct ?? 80));
  const [afaRate, setAfaRate] = useState(String(property?.afa_rate_pct ?? 2));
  const [estimatedValue, setEstimatedValue] = useState(
    property?.estimated_value_eur != null ? String(property.estimated_value_eur) : ""
  );
  const [saving, setSaving] = useState(false);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    onFeedback(null);

    try {
      const furnitureEur = num(furniture);
      const res = await fetch("/api/immo/economics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: property?.id || undefined,
          slug: property?.slug ?? "we-14-warthaer",
          name,
          address: address || null,
          purchaseDate: purchaseDate || null,
          purchasePriceEur: num(purchasePrice),
          furnitureEur,
          brokerEur: num(broker),
          notaryEur: num(notary),
          landRegistryEur: num(landRegistry),
          transferTaxEur: num(transferTax),
          initialRenovationEur: num(renovation),
          equityInvestedEur: num(equity),
          buildingSharePct: num(buildingShare, 80),
          afaRatePct: num(afaRate, 2),
          estimatedValueEur: estimatedValue.trim() ? num(estimatedValue) : null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onFeedback(data.error ?? "Speichern fehlgeschlagen.");
        return;
      }
      const saved: PropertyRecord = data.property ?? {
        ...(property ?? {
          id: "",
          slug: "we-14-warthaer",
          value_updated_at: null,
        }),
        name,
        address: address || null,
        purchase_date: purchaseDate || null,
        purchase_price_eur: num(purchasePrice),
        furniture_eur: furnitureEur,
        broker_eur: num(broker),
        notary_eur: num(notary),
        land_registry_eur: num(landRegistry),
        transfer_tax_eur: num(transferTax),
        initial_renovation_eur: num(renovation),
        equity_invested_eur: num(equity),
        building_share_pct: num(buildingShare, 80),
        afa_rate_pct: num(afaRate, 2),
        estimated_value_eur: estimatedValue.trim() ? num(estimatedValue) : null,
      };
      await onSaved(saved);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSave}
      className="grid gap-4 rounded-3xl border border-[#242E42] bg-[#111622] p-6 md:grid-cols-3"
    >
      <h2 className="text-base font-semibold text-slate-100 md:col-span-3">
        Objekt- &amp; Anschaffungsstammdaten
      </h2>

      <label className="space-y-1 text-xs text-slate-300">
        <span>Objektname</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-sm text-slate-100"
        />
      </label>
      <label className="space-y-1 text-xs text-slate-300">
        <span>Adresse</span>
        <input
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-sm text-slate-100"
        />
      </label>
      <label className="space-y-1 text-xs text-slate-300">
        <span>Kaufdatum</span>
        <input
          type="date"
          value={purchaseDate}
          onChange={(e) => setPurchaseDate(e.target.value)}
          className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-sm text-slate-100"
        />
      </label>

      <label className="space-y-1 text-xs text-slate-300">
        <span>Kaufpreis (€)</span>
        <input
          value={purchasePrice}
          onChange={(e) => setPurchasePrice(e.target.value)}
          className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 tabular-nums"
        />
      </label>
      <label className="space-y-1 text-xs text-slate-300">
        <span>Inventar / Einrichtung (€)</span>
        <input
          value={furniture}
          onChange={(e) => setFurniture(e.target.value)}
          className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 tabular-nums"
        />
      </label>
      <label className="space-y-1 text-xs text-slate-300">
        <span>Makler (€)</span>
        <input
          value={broker}
          onChange={(e) => setBroker(e.target.value)}
          className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 tabular-nums"
        />
      </label>

      <label className="space-y-1 text-xs text-slate-300">
        <span>Notar (€)</span>
        <input
          value={notary}
          onChange={(e) => setNotary(e.target.value)}
          className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 tabular-nums"
        />
      </label>
      <label className="space-y-1 text-xs text-slate-300">
        <span>Grundbuch (€)</span>
        <input
          value={landRegistry}
          onChange={(e) => setLandRegistry(e.target.value)}
          className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 tabular-nums"
        />
      </label>
      <label className="space-y-1 text-xs text-slate-300">
        <span>Grunderwerbsteuer (€)</span>
        <input
          value={transferTax}
          onChange={(e) => setTransferTax(e.target.value)}
          className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 tabular-nums"
        />
      </label>

      <label className="space-y-1 text-xs text-slate-300">
        <span>Anfängliche Renovierung (€)</span>
        <input
          value={renovation}
          onChange={(e) => setRenovation(e.target.value)}
          className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 tabular-nums"
        />
      </label>
      <label className="space-y-1 text-xs text-slate-300">
        <span>Eingesetztes Eigenkapital (€)</span>
        <input
          value={equity}
          onChange={(e) => setEquity(e.target.value)}
          className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 tabular-nums"
        />
      </label>
      <label className="space-y-1 text-xs text-slate-300">
        <span>Gebäudeanteil AfA (%)</span>
        <input
          value={buildingShare}
          onChange={(e) => setBuildingShare(e.target.value)}
          className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 tabular-nums"
        />
      </label>

      <label className="space-y-1 text-xs text-slate-300">
        <span>AfA-Satz (% p.a.)</span>
        <input
          value={afaRate}
          onChange={(e) => setAfaRate(e.target.value)}
          className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 tabular-nums"
        />
      </label>
      <label className="space-y-1 text-xs text-slate-300">
        <span>Geschätzter Marktwert (€, optional)</span>
        <input
          value={estimatedValue}
          onChange={(e) => setEstimatedValue(e.target.value)}
          placeholder="z. B. 245000"
          className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 tabular-nums"
        />
      </label>

      <div className="flex items-end justify-end">
        <button
          type="submit"
          disabled={saving}
          className="w-full rounded-xl bg-amber-400 px-4 py-2 text-sm font-semibold text-[#111622] hover:bg-amber-300 disabled:opacity-50"
        >
          {saving ? "Speichert…" : "Stammdaten speichern"}
        </button>
      </div>

      {feedback && (
        <p className="rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-2 text-xs text-amber-200 md:col-span-3">
          {feedback}
        </p>
      )}
    </form>
  );
}