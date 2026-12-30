"use client";

import type { EconomicsViewRow } from "../EconomicsClient";

export interface EconomicsSummary {
  totalAcquisitionCostEur: number;
  incidentalPurchaseCostEur: number;
  netEquityValueEur: number | null;
  loanToValuePct: number | null;
  annualCashflowAfterDebtEur: number;
  annualAfaEstimateEur: number;
  operatingNetEur: number;
}

interface Props {
  summary: EconomicsSummary;
  economicsRow: EconomicsViewRow | null;
  loanDebtSum: number;
  loanRateSum: number;
  refreshing: boolean;
  onRefresh: () => void;
  onApplyJournalValue: (
    field: "notary_eur" | "land_registry_eur" | "initial_renovation_eur",
    value: number
  ) => void;
}

const eur = new Intl.NumberFormat("de-DE", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
});

export function KpiAndJournalBar({
  summary,
  economicsRow,
  loanDebtSum,
  loanRateSum,
  refreshing,
  onRefresh,
  onApplyJournalValue,
}: Props) {
  const journalNotaryEur = Number(economicsRow?.journal_notary_eur ?? 0);
  const journalLandRegistryEur = Number(economicsRow?.journal_land_registry_eur ?? 0);
  const journalCapexEur = Number(economicsRow?.journal_capex_eur ?? 0);

  return (
    <>
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#242E42] bg-[#111622] p-4">
          <p className="text-xs text-slate-400">Gesamtkosten (inkl. NK)</p>
          <p className="mt-1 text-xl font-semibold text-slate-100 tabular-nums">
            {eur.format(summary.totalAcquisitionCostEur)}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            NK: {eur.format(summary.incidentalPurchaseCostEur)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#242E42] bg-[#111622] p-4">
          <p className="text-xs text-slate-400">Restschuld Darlehen</p>
          <p className="mt-1 text-xl font-semibold text-amber-300 tabular-nums">
            {eur.format(loanDebtSum)}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Rate: {eur.format(loanRateSum)} / Monat
          </p>
        </div>
        <div className="rounded-2xl border border-[#242E42] bg-[#111622] p-4">
          <p className="text-xs text-slate-400">Netto-Eigenkapital (Wert − Schuld)</p>
          <p className="mt-1 text-xl font-semibold text-emerald-300 tabular-nums">
            {summary.netEquityValueEur !== null ? eur.format(summary.netEquityValueEur) : "—"}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Beleihung: {summary.loanToValuePct !== null ? `${summary.loanToValuePct} %` : "—"}
          </p>
        </div>
        <div className="rounded-2xl border border-[#242E42] bg-[#111622] p-4">
          <p className="text-xs text-slate-400">Cashflow nach Rate (Jahr)</p>
          <p
            className={`mt-1 text-xl font-semibold tabular-nums ${
              summary.annualCashflowAfterDebtEur >= 0 ? "text-emerald-300" : "text-red-300"
            }`}
          >
            {eur.format(summary.annualCashflowAfterDebtEur)}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            AfA-Richtwert: {eur.format(summary.annualAfaEstimateEur)} / J.
          </p>
        </div>
      </section>

      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#242E42] bg-[#111622] px-5 py-3 text-xs text-slate-300">
        <div className="flex flex-wrap items-center gap-4">
          <span>
            Journal Notar: <strong className="tabular-nums">{eur.format(journalNotaryEur)}</strong>
          </span>
          <span>
            Journal Grundbuch:{" "}
            <strong className="tabular-nums">{eur.format(journalLandRegistryEur)}</strong>
          </span>
          <span>
            Journal Capex (initial):{" "}
            <strong className="tabular-nums">{eur.format(journalCapexEur)}</strong>
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={refreshing}
            onClick={onRefresh}
            className="rounded-lg border border-[#242E42] px-3 py-1 text-slate-300 hover:bg-[#171E2E] disabled:opacity-50"
          >
            {refreshing ? "Aktualisiert…" : "Journal neu laden"}
          </button>
          <button
            type="button"
            onClick={() => onApplyJournalValue("notary_eur", journalNotaryEur)}
            className="rounded-lg border border-[#242E42] px-3 py-1 text-slate-200 hover:bg-[#171E2E]"
          >
            Notar übernehmen
          </button>
          <button
            type="button"
            onClick={() => onApplyJournalValue("land_registry_eur", journalLandRegistryEur)}
            className="rounded-lg border border-[#242E42] px-3 py-1 text-slate-200 hover:bg-[#171E2E]"
          >
            Grundbuch übernehmen
          </button>
          <button
            type="button"
            onClick={() => onApplyJournalValue("initial_renovation_eur", journalCapexEur)}
            className="rounded-lg border border-[#242E42] px-3 py-1 text-slate-200 hover:bg-[#171E2E]"
          >
            Capex übernehmen
          </button>
        </div>
      </section>
    </>
  );
}