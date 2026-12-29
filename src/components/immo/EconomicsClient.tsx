"use client";

import { useCallback, useMemo, useState } from "react";
import {
  calculatePropertyEconomics,
  simulateLoanAndWealthTrajectory,
} from "@/lib/immoEconomics";

export interface PropertyRecord {
  id: string;
  slug: string;
  name: string;
  address: string | null;
  purchase_date: string | null;
  purchase_price_eur: number;
  broker_eur: number;
  notary_eur: number;
  land_registry_eur: number;
  transfer_tax_eur: number;
  initial_renovation_eur: number;
  equity_invested_eur: number;
  building_share_pct: number;
  afa_rate_pct: number;
  estimated_value_eur: number | null;
  value_updated_at: string | null;
}

export interface EconomicsViewRow {
  property_id: string;
  operating_income_eur: number;
  operating_expense_eur: number;
  operating_net_eur: number;
  journal_capex_eur: number;
  journal_notary_eur?: number;
  journal_land_registry_eur?: number;
  active_monthly_payment_eur: number;
  remaining_debt_eur: number;
}

export interface LoanRecord {
  id: string;
  property_id: string | null;
  label: string;
  monthly_payment_eur: number;
  principal_eur: number | null;
  remaining_debt_eur: number | null;
  interest_rate_pct: number | null;
  initial_repayment_pct?: number | null;
  fixed_until?: string | null;
  is_active: boolean;
}

interface Props {
  initialProperty: PropertyRecord | null;
  initialEconomics: EconomicsViewRow | null;
  loans: LoanRecord[];
}

const eur = new Intl.NumberFormat("de-DE", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
});

function num(v: string, fallback = 0): number {
  const n = Number(v.replace(",", "."));
  return Number.isFinite(n) ? Math.max(0, n) : fallback;
}

export function EconomicsClient({
  initialProperty,
  initialEconomics,
  loans: initialLoans,
}: Props) {
  const [propertyId, setPropertyId] = useState<string | null>(initialProperty?.id ?? null);
  const [name, setName] = useState(initialProperty?.name ?? "WE 14 – Warthaer Str. 14");
  const [address, setAddress] = useState(initialProperty?.address ?? "Warthaer Str. 14, Dresden");
  const [purchaseDate, setPurchaseDate] = useState(initialProperty?.purchase_date ?? "2026-08-01");
  const [purchasePrice, setPurchasePrice] = useState(String(initialProperty?.purchase_price_eur ?? 0));
  const [broker, setBroker] = useState(String(initialProperty?.broker_eur ?? 0));
  const [notary, setNotary] = useState(String(initialProperty?.notary_eur ?? 0));
  const [landRegistry, setLandRegistry] = useState(String(initialProperty?.land_registry_eur ?? 0));
  const [transferTax, setTransferTax] = useState(String(initialProperty?.transfer_tax_eur ?? 0));
  const [renovation, setRenovation] = useState(String(initialProperty?.initial_renovation_eur ?? 0));
  const [equity, setEquity] = useState(String(initialProperty?.equity_invested_eur ?? 0));
  const [buildingShare, setBuildingShare] = useState(String(initialProperty?.building_share_pct ?? 80));
  const [afaRate, setAfaRate] = useState(String(initialProperty?.afa_rate_pct ?? 2));
  const [estimatedValue, setEstimatedValue] = useState(
    initialProperty?.estimated_value_eur != null ? String(initialProperty.estimated_value_eur) : ""
  );

  const [economicsRow, setEconomicsRow] = useState<EconomicsViewRow | null>(initialEconomics);
  const [loans, setLoans] = useState<LoanRecord[]>(initialLoans);
  const [loanDrafts, setLoanDrafts] = useState<
    Record<
      string,
      {
        remainingDebt: string;
        interestRate: string;
        monthlyPayment: string;
        fixedUntil: string;
        assignedToProperty: boolean;
      }
    >
  >(() =>
    Object.fromEntries(
      initialLoans.map((l) => [
        l.id,
        {
          remainingDebt: String(l.remaining_debt_eur ?? l.principal_eur ?? 0),
          interestRate: String(l.interest_rate_pct ?? 0),
          monthlyPayment: String(l.monthly_payment_eur ?? 0),
          fixedUntil: l.fixed_until ? l.fixed_until.slice(0, 10) : "",
          assignedToProperty: Boolean(initialProperty?.id && l.property_id === initialProperty.id),
        },
      ])
    )
  );
  const [savingLoanId, setSavingLoanId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Simulations-Regler
  const [simYears, setSimYears] = useState(15);
  const [simInterestPct, setSimInterestPct] = useState(() => {
    const active = initialLoans.find((l) => l.is_active && l.interest_rate_pct != null);
    return active?.interest_rate_pct ?? 3.5;
  });
  const [simAppreciationPct, setSimAppreciationPct] = useState(1.5);
  const [vacancyPct, setVacancyPct] = useState(0);

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const refreshEconomicsFromApi = useCallback(async (targetPropertyId?: string | null) => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/immo/economics", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json().catch(() => null);
      if (!data) return;

      const rows = Array.isArray(data.economics) ? (data.economics as EconomicsViewRow[]) : [];
      const activeId = targetPropertyId ?? propertyId;
      const matched =
        (activeId ? rows.find((r) => r.property_id === activeId) : undefined) ?? rows[0] ?? null;
      if (matched) {
        setEconomicsRow(matched);
      }

      if (Array.isArray(data.loans)) {
        const nextLoans = data.loans as LoanRecord[];
        setLoans(nextLoans);
        setLoanDrafts(
          Object.fromEntries(
            nextLoans.map((l) => [
              l.id,
              {
                remainingDebt: String(l.remaining_debt_eur ?? l.principal_eur ?? 0),
                interestRate: String(l.interest_rate_pct ?? 0),
                monthlyPayment: String(l.monthly_payment_eur ?? 0),
                fixedUntil: l.fixed_until ? l.fixed_until.slice(0, 10) : "",
                assignedToProperty: Boolean(activeId && l.property_id === activeId),
              },
            ])
          )
        );
      }
    } finally {
      setRefreshing(false);
    }
  }, [propertyId]);

  const journalNotaryEur = Number(economicsRow?.journal_notary_eur ?? 0);
  const journalLandRegistryEur = Number(economicsRow?.journal_land_registry_eur ?? 0);
  const journalCapexEur = Number(economicsRow?.journal_capex_eur ?? 0);

  const activeLoans = loans.filter((l) => l.is_active);
  const loanRateSum = activeLoans.reduce(
    (sum, l) => sum + Number(l.monthly_payment_eur || 0),
    0
  );
  const loanDebtSum = loans.reduce(
    (sum, l) => sum + Number(l.remaining_debt_eur ?? l.principal_eur ?? 0),
    0
  );

  const opIncome = (economicsRow?.operating_income_eur ?? 0) * (1 - vacancyPct / 100);
  const opExpense = economicsRow?.operating_expense_eur ?? 0;

  const summary = useMemo(
    () =>
      calculatePropertyEconomics({
        purchasePriceEur: num(purchasePrice),
        brokerEur: num(broker),
        notaryEur: num(notary),
        landRegistryEur: num(landRegistry),
        transferTaxEur: num(transferTax),
        initialRenovationEur: num(renovation),
        equityInvestedEur: num(equity),
        buildingSharePct: num(buildingShare, 80),
        afaRatePct: num(afaRate, 2),
        estimatedValueEur: estimatedValue.trim() ? num(estimatedValue) : null,
        operatingIncomeEur: opIncome,
        operatingExpenseEur: opExpense,
        journalCapexEur,
        activeMonthlyPaymentEur: loanRateSum,
        remainingDebtEur: loanDebtSum,
      }),
    [
      purchasePrice,
      broker,
      notary,
      landRegistry,
      transferTax,
      renovation,
      equity,
      buildingShare,
      afaRate,
      estimatedValue,
      opIncome,
      opExpense,
      journalCapexEur,
      loanRateSum,
      loanDebtSum,
    ]
  );

  const trajectory = useMemo(() => {
    const months = simYears * 12;
    const baseValue = estimatedValue.trim() ? num(estimatedValue) : num(purchasePrice);
    const points = simulateLoanAndWealthTrajectory({
      principalEur: loanDebtSum,
      interestRatePct: simInterestPct,
      monthlyPaymentEur: loanRateSum,
      months,
      annualAppreciationPct: simAppreciationPct,
      initialPropertyValueEur: baseValue > 0 ? baseValue : undefined,
      monthlyOperatingNetEur: summary.operatingNetEur,
      equityInvestedEur: num(equity),
    });
    return points.filter((_, idx) => (idx + 1) % 12 === 0);
  }, [
    simYears,
    estimatedValue,
    purchasePrice,
    loanDebtSum,
    simInterestPct,
    loanRateSum,
    simAppreciationPct,
    summary.operatingNetEur,
    equity,
  ]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    try {
      const res = await fetch("/api/immo/economics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: propertyId ?? undefined,
          slug: initialProperty?.slug ?? "we-14-warthaer",
          name,
          address: address || null,
          purchaseDate: purchaseDate || null,
          purchasePriceEur: num(purchasePrice),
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
        setFeedback(data.error ?? "Speichern fehlgeschlagen.");
        return;
      }
      const nextId = data.property?.id ?? propertyId;
      if (data.property?.id) {
        setPropertyId(data.property.id);
      }
      await refreshEconomicsFromApi(nextId);
      setFeedback("Objekt- & Finanzierungsdaten gespeichert und Kennzahlen aktualisiert.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveLoan(loanId: string) {
    const draft = loanDrafts[loanId];
    if (!draft) return;
    setSavingLoanId(loanId);
    setFeedback(null);

    try {
      const res = await fetch("/api/immo/loans", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: loanId,
          propertyId: draft.assignedToProperty ? propertyId : null,
          remainingDebtEur: num(draft.remainingDebt),
          interestRatePct: num(draft.interestRate),
          monthlyPaymentEur: Math.max(0.01, num(draft.monthlyPayment, 0.01)),
          fixedUntil: draft.fixedUntil.trim() ? draft.fixedUntil.trim() : null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.schedule) {
        setFeedback(data.error ?? "Darlehen konnte nicht aktualisiert werden.");
        return;
      }
      setLoans((prev) => prev.map((l) => (l.id === loanId ? data.schedule : l)));
      await refreshEconomicsFromApi(propertyId);
      setFeedback(`Darlehen „${data.schedule.label}“ aktualisiert.`);
    } finally {
      setSavingLoanId(null);
    }
  }

  return (
    <div className="space-y-6">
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
              summary.annualCashflowAfterDebtEur >= 0
                ? "text-emerald-300"
                : "text-red-300"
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
            Journal Grundbuch: <strong className="tabular-nums">{eur.format(journalLandRegistryEur)}</strong>
          </span>
          <span>
            Journal Capex (initial): <strong className="tabular-nums">{eur.format(journalCapexEur)}</strong>
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void refreshEconomicsFromApi(propertyId)}
            className="rounded-lg border border-[#242E42] px-3 py-1 text-slate-300 hover:bg-[#171E2E] disabled:opacity-50"
          >
            {refreshing ? "Aktualisiert…" : "Journal neu laden"}
          </button>
          <button
            type="button"
            onClick={() => setNotary(String(journalNotaryEur))}
            className="rounded-lg border border-[#242E42] px-3 py-1 text-slate-200 hover:bg-[#171E2E]"
          >
            Notar übernehmen
          </button>
          <button
            type="button"
            onClick={() => setLandRegistry(String(journalLandRegistryEur))}
            className="rounded-lg border border-[#242E42] px-3 py-1 text-slate-200 hover:bg-[#171E2E]"
          >
            Grundbuch übernehmen
          </button>
          <button
            type="button"
            onClick={() => setRenovation(String(journalCapexEur))}
            className="rounded-lg border border-[#242E42] px-3 py-1 text-slate-200 hover:bg-[#171E2E]"
          >
            Capex übernehmen
          </button>
        </div>
      </section>

      <section className="space-y-3 rounded-3xl border border-[#242E42] bg-[#111622] p-6">
        <h2 className="text-base font-semibold text-slate-100">
          Darlehen & Verknüpfung mit {name}
        </h2>
        {loans.length === 0 ? (
          <p className="text-xs text-slate-400">Keine Darlehenszeilen vorhanden.</p>
        ) : (
          <div className="space-y-3">
            {loans.map((loan) => {
              const draft = loanDrafts[loan.id];
              if (!draft) return null;
              return (
                <div
                  key={loan.id}
                  className="grid gap-3 rounded-2xl border border-[#242E42] bg-[#0B0F17] p-4 md:grid-cols-6 md:items-end"
                >
                  <div className="md:col-span-2">
                    <p className="text-sm font-medium text-slate-100">{loan.label}</p>
                    <label className="mt-1 flex items-center gap-2 text-xs text-slate-400">
                      <input
                        type="checkbox"
                        checked={draft.assignedToProperty}
                        disabled={!propertyId}
                        onChange={(e) =>
                          setLoanDrafts((prev) => ({
                            ...prev,
                            [loan.id]: { ...draft, assignedToProperty: e.target.checked },
                          }))
                        }
                      />
                      <span>Objekt verknüpft</span>
                    </label>
                  </div>
                  <label className="space-y-1 text-xs text-slate-300">
                    <span>Restschuld (€)</span>
                    <input
                      value={draft.remainingDebt}
                      onChange={(e) =>
                        setLoanDrafts((prev) => ({
                          ...prev,
                          [loan.id]: { ...draft, remainingDebt: e.target.value },
                        }))
                      }
                      className="w-full rounded-lg border border-[#242E42] bg-[#111622] px-2.5 py-1.5 text-slate-100 tabular-nums"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-slate-300">
                    <span>Zins (% p.a.)</span>
                    <input
                      value={draft.interestRate}
                      onChange={(e) =>
                        setLoanDrafts((prev) => ({
                          ...prev,
                          [loan.id]: { ...draft, interestRate: e.target.value },
                        }))
                      }
                      className="w-full rounded-lg border border-[#242E42] bg-[#111622] px-2.5 py-1.5 text-slate-100 tabular-nums"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-slate-300">
                    <span>Rate (€/M)</span>
                    <input
                      value={draft.monthlyPayment}
                      onChange={(e) =>
                        setLoanDrafts((prev) => ({
                          ...prev,
                          [loan.id]: { ...draft, monthlyPayment: e.target.value },
                        }))
                      }
                      className="w-full rounded-lg border border-[#242E42] bg-[#111622] px-2.5 py-1.5 text-slate-100 tabular-nums"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={savingLoanId === loan.id}
                    onClick={() => void handleSaveLoan(loan.id)}
                    className="rounded-lg bg-amber-400 px-3 py-2 text-xs font-semibold text-[#111622] hover:bg-amber-300 disabled:opacity-50"
                  >
                    {savingLoanId === loan.id ? "Speichert…" : "Darlehen sichern"}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <form
        onSubmit={handleSave}
        className="grid gap-4 rounded-3xl border border-[#242E42] bg-[#111622] p-6 md:grid-cols-3"
      >
        <h2 className="text-base font-semibold text-slate-100 md:col-span-3">
          Objekt- & Anschaffungsstammdaten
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
          <input value={purchasePrice} onChange={(e) => setPurchasePrice(e.target.value)} className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 tabular-nums" />
        </label>
        <label className="space-y-1 text-xs text-slate-300">
          <span>Makler (€)</span>
          <input value={broker} onChange={(e) => setBroker(e.target.value)} className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 tabular-nums" />
        </label>
        <label className="space-y-1 text-xs text-slate-300">
          <span>Notar (€)</span>
          <input value={notary} onChange={(e) => setNotary(e.target.value)} className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 tabular-nums" />
        </label>

        <label className="space-y-1 text-xs text-slate-300">
          <span>Grundbuch (€)</span>
          <input value={landRegistry} onChange={(e) => setLandRegistry(e.target.value)} className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 tabular-nums" />
        </label>
        <label className="space-y-1 text-xs text-slate-300">
          <span>Grunderwerbsteuer (€)</span>
          <input value={transferTax} onChange={(e) => setTransferTax(e.target.value)} className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 tabular-nums" />
        </label>
        <label className="space-y-1 text-xs text-slate-300">
          <span>Anfängliche Renovierung (€)</span>
          <input value={renovation} onChange={(e) => setRenovation(e.target.value)} className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 tabular-nums" />
        </label>

        <label className="space-y-1 text-xs text-slate-300">
          <span>Eingesetztes Eigenkapital (€)</span>
          <input value={equity} onChange={(e) => setEquity(e.target.value)} className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 tabular-nums" />
        </label>
        <label className="space-y-1 text-xs text-slate-300">
          <span>Gebäudeanteil AfA (%)</span>
          <input value={buildingShare} onChange={(e) => setBuildingShare(e.target.value)} className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 tabular-nums" />
        </label>
        <label className="space-y-1 text-xs text-slate-300">
          <span>AfA-Satz (% p.a.)</span>
          <input value={afaRate} onChange={(e) => setAfaRate(e.target.value)} className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 tabular-nums" />
        </label>

        <label className="space-y-1 text-xs text-slate-300 md:col-span-2">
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

      <section className="space-y-4 rounded-3xl border border-[#242E42] bg-[#111622] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-slate-100">
            Langfrist-Projektion (Restschuld, Nettovermögen & Cashflow)
          </h2>
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
            <label className="flex items-center gap-2">
              <span>Horizont: {simYears} J.</span>
              <input type="range" min={5} max={35} value={simYears} onChange={(e) => setSimYears(Number(e.target.value))} />
            </label>
            <label className="flex items-center gap-2">
              <span>Zins: {simInterestPct.toFixed(1)} %</span>
              <input type="range" min={0.5} max={8} step={0.1} value={simInterestPct} onChange={(e) => setSimInterestPct(Number(e.target.value))} />
            </label>
            <label className="flex items-center gap-2">
              <span>Wertentwicklung: {simAppreciationPct.toFixed(1)} %</span>
              <input type="range" min={-2} max={5} step={0.1} value={simAppreciationPct} onChange={(e) => setSimAppreciationPct(Number(e.target.value))} />
            </label>
            <label className="flex items-center gap-2">
              <span>Leerstand: {vacancyPct} %</span>
              <input type="range" min={0} max={25} step={1} value={vacancyPct} onChange={(e) => setVacancyPct(Number(e.target.value))} />
            </label>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead className="border-b border-[#242E42] text-slate-400">
              <tr>
                <th className="py-2 pr-4">Jahr</th>
                <th className="py-2 pr-4">Restschuld</th>
                <th className="py-2 pr-4">Objektwert</th>
                <th className="py-2 pr-4">Nettovermögen</th>
                <th className="py-2">Kum. Cashflow</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1D2536] text-slate-200">
              {trajectory.map((pt) => (
                <tr key={pt.monthIndex}>
                  <td className="py-2 pr-4">J{pt.monthIndex / 12}</td>
                  <td className="py-2 pr-4">{eur.format(pt.remainingDebtEur)}</td>
                  <td className="py-2 pr-4">
                    {pt.estimatedValueEur !== null ? eur.format(pt.estimatedValueEur) : "—"}
                  </td>
                  <td className="py-2 pr-4">
                    {pt.netWorthEur !== null ? eur.format(pt.netWorthEur) : "—"}
                  </td>
                  <td className="py-2">
                    {pt.cumulativeCashflowEur !== null ? eur.format(pt.cumulativeCashflowEur) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}