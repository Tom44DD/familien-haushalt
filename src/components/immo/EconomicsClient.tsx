"use client";

import { useCallback, useMemo, useState } from "react";
import {
  calculatePropertyEconomics,
  simulateLoanAndWealthTrajectory,
} from "@/lib/immoEconomics";
import { KpiAndJournalBar } from "./economics/KpiAndJournalBar";
import { LoansSection } from "./economics/LoansSection";
import { PropertyMasterForm } from "./economics/PropertyMasterForm";
import { ValuationHistorySection } from "./economics/ValuationHistorySection";
import {
  WealthProjectionSection,
  type ProjectionParams,
  type YearlyRow,
} from "./economics/WealthProjectionSection";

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

const eurCompact = new Intl.NumberFormat("de-DE", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
});

export function EconomicsClient({
  initialProperty,
  initialEconomics,
  loans: initialLoans,
}: Props) {
  const [property, setProperty] = useState<PropertyRecord | null>(initialProperty);
  const [economicsRow, setEconomicsRow] = useState<EconomicsViewRow | null>(initialEconomics);
  const [loans, setLoans] = useState<LoanRecord[]>(initialLoans);
  const [refreshing, setRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [formKeyVersion, setFormKeyVersion] = useState(0);

  const [simYears, setSimYears] = useState(15);
  const [simInterestPct, setSimInterestPct] = useState(() => {
    const active = initialLoans.find((l) => l.is_active && l.interest_rate_pct != null);
    return active?.interest_rate_pct ?? 3.5;
  });
  const [simFollowUpInterestPct, setSimFollowUpInterestPct] = useState(4.5);
  const [simAppreciationPct, setSimAppreciationPct] = useState(1.5);
  const [vacancyPct, setVacancyPct] = useState(0);
  const [annualSpecialRepaymentEur, setAnnualSpecialRepaymentEur] = useState(0);
  const [marginalTaxRatePct, setMarginalTaxRatePct] = useState(0);
  const [reservePerSqmMonthEur, setReservePerSqmMonthEur] = useState(0);

  const propertyId = property?.id ?? null;

  const refreshEconomicsFromApi = useCallback(
    async (targetPropertyId?: string | null) => {
      setRefreshing(true);
      try {
        const res = await fetch("/api/immo/economics", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json().catch(() => null);
        if (!data) return;

        const activeId = targetPropertyId ?? propertyId;

        const props = Array.isArray(data.properties) ? (data.properties as PropertyRecord[]) : [];
        const matchedProp =
          (activeId ? props.find((p) => p.id === activeId) : undefined) ?? props[0] ?? null;
        if (matchedProp) setProperty(matchedProp);

        const rows = Array.isArray(data.economics) ? (data.economics as EconomicsViewRow[]) : [];
        const matched =
          (activeId ? rows.find((r) => r.property_id === activeId) : undefined) ?? rows[0] ?? null;
        if (matched) setEconomicsRow(matched);

        if (Array.isArray(data.loans)) {
          setLoans(data.loans as LoanRecord[]);
        }
      } finally {
        setRefreshing(false);
      }
    },
    [propertyId]
  );

  const activeLoans = loans.filter((l) => l.is_active);
  const loanRateSum = activeLoans.reduce((s, l) => s + Number(l.monthly_payment_eur || 0), 0);
  const loanDebtSum = loans.reduce(
    (s, l) => s + Number(l.remaining_debt_eur ?? l.principal_eur ?? 0),
    0
  );

  const fixedUntilMonths = useMemo(() => {
    const earliestFixed = activeLoans
      .map((l) => l.fixed_until)
      .filter((d): d is string => Boolean(d))
      .sort()[0];
    if (!earliestFixed) return null;
    const now = new Date();
    const target = new Date(earliestFixed);
    const diff =
      (target.getFullYear() - now.getFullYear()) * 12 +
      (target.getMonth() - now.getMonth());
    return diff > 0 ? diff : 0;
  }, [activeLoans]);

  const opIncome = (economicsRow?.operating_income_eur ?? 0) * (1 - vacancyPct / 100);
  const opExpense = economicsRow?.operating_expense_eur ?? 0;
  const journalCapexEur = Number(economicsRow?.journal_capex_eur ?? 0);

  const summary = useMemo(
    () =>
      calculatePropertyEconomics({
        purchasePriceEur: property?.purchase_price_eur ?? 0,
        brokerEur: property?.broker_eur ?? 0,
        notaryEur: property?.notary_eur ?? 0,
        landRegistryEur: property?.land_registry_eur ?? 0,
        transferTaxEur: property?.transfer_tax_eur ?? 0,
        initialRenovationEur: property?.initial_renovation_eur ?? 0,
        equityInvestedEur: property?.equity_invested_eur ?? 0,
        buildingSharePct: property?.building_share_pct ?? 80,
        afaRatePct: property?.afa_rate_pct ?? 2,
        estimatedValueEur: property?.estimated_value_eur ?? null,
        operatingIncomeEur: opIncome,
        operatingExpenseEur: opExpense,
        journalCapexEur,
        activeMonthlyPaymentEur: loanRateSum,
        remainingDebtEur: loanDebtSum,
      }),
    [property, opIncome, opExpense, journalCapexEur, loanRateSum, loanDebtSum]
  );

  const valuationMetrics = useMemo(() => {
    if (!property || property.estimated_value_eur == null) return null;
    const est = Number(property.estimated_value_eur);
    const deltaVsPurchaseEur = est - Number(property.purchase_price_eur || 0);
    const impliedEquityEur = est - loanDebtSum;
    const equityRatioPct = est > 0 ? (impliedEquityEur / est) * 100 : null;
    return { est, deltaVsPurchaseEur, impliedEquityEur, equityRatioPct };
  }, [property, loanDebtSum]);

  const yearlyRows = useMemo<YearlyRow[]>(() => {
    const months = simYears * 12;
    const baseValue = property?.estimated_value_eur ?? property?.purchase_price_eur ?? 0;
    const points = simulateLoanAndWealthTrajectory({
      principalEur: loanDebtSum,
      interestRatePct: simInterestPct,
      followUpInterestRatePct: simFollowUpInterestPct,
      fixedUntilMonths,
      monthlyPaymentEur: loanRateSum,
      months,
      annualAppreciationPct: simAppreciationPct,
      initialPropertyValueEur: baseValue > 0 ? baseValue : undefined,
      monthlyOperatingNetEur: summary.operatingNetEur,
      equityInvestedEur: property?.equity_invested_eur ?? 0,
    });

    let debt = loanDebtSum;
    let cumulativeTaxShield = 0;
    let cumulativeReserve = 0;
    const out: YearlyRow[] = [];

    for (let y = 0; y < simYears; y++) {
      const slice = points.slice(y * 12, (y + 1) * 12);
      if (slice.length === 0) break;
      const last = slice[slice.length - 1];
      const special = Math.min(annualSpecialRepaymentEur, debt);
      debt = Math.max(0, last.remainingDebtEur - special);

      const interestYear = slice.reduce((s, p) => s + p.interestEur, 0);
      const principalYear = slice.reduce((s, p) => s + p.principalRepaidEur, 0) + special;
      const taxShieldYear =
        (interestYear + summary.annualAfaEstimateEur) * (marginalTaxRatePct / 100);
      const reserveYear = reservePerSqmMonthEur * 12;

      cumulativeTaxShield += taxShieldYear;
      cumulativeReserve += reserveYear;

      out.push({
        year: y + 1,
        interestYearEur: interestYear,
        principalYearEur: principalYear,
        remainingDebtEur: debt,
        isPostFixedRate: last.isPostFixedRate,
        estimatedValueEur: last.estimatedValueEur,
        netWorthEur: last.estimatedValueEur !== null ? last.estimatedValueEur - debt : null,
        cumulativeCashflowEur:
          last.cumulativeCashflowEur !== null
            ? last.cumulativeCashflowEur + cumulativeTaxShield - cumulativeReserve
            : null,
      });
    }
    return out;
  }, [
    simYears,
    property,
    loanDebtSum,
    simInterestPct,
    simFollowUpInterestPct,
    fixedUntilMonths,
    loanRateSum,
    simAppreciationPct,
    summary.operatingNetEur,
    summary.annualAfaEstimateEur,
    annualSpecialRepaymentEur,
    marginalTaxRatePct,
    reservePerSqmMonthEur,
  ]);

  const handleChangeParams = useCallback((next: Partial<ProjectionParams>) => {
    if (next.simYears !== undefined) setSimYears(next.simYears);
    if (next.simInterestPct !== undefined) setSimInterestPct(next.simInterestPct);
    if (next.simFollowUpInterestPct !== undefined)
      setSimFollowUpInterestPct(next.simFollowUpInterestPct);
    if (next.simAppreciationPct !== undefined) setSimAppreciationPct(next.simAppreciationPct);
    if (next.vacancyPct !== undefined) setVacancyPct(next.vacancyPct);
    if (next.annualSpecialRepaymentEur !== undefined)
      setAnnualSpecialRepaymentEur(next.annualSpecialRepaymentEur);
    if (next.marginalTaxRatePct !== undefined) setMarginalTaxRatePct(next.marginalTaxRatePct);
    if (next.reservePerSqmMonthEur !== undefined)
      setReservePerSqmMonthEur(next.reservePerSqmMonthEur);
  }, []);

  const handleApplyJournalValue = useCallback(
    (field: "notary_eur" | "land_registry_eur" | "initial_renovation_eur", value: number) => {
      setProperty((prev) =>
        prev
          ? { ...prev, [field]: value }
          : {
              id: "",
              slug: "we-14-warthaer",
              name: "WE 14 – Warthaer Str. 14",
              address: "Warthaer Str. 14, Dresden",
              purchase_date: "2026-08-01",
              purchase_price_eur: 0,
              broker_eur: 0,
              notary_eur: field === "notary_eur" ? value : 0,
              land_registry_eur: field === "land_registry_eur" ? value : 0,
              transfer_tax_eur: 0,
              initial_renovation_eur: field === "initial_renovation_eur" ? value : 0,
              equity_invested_eur: 0,
              building_share_pct: 80,
              afa_rate_pct: 2,
              estimated_value_eur: null,
              value_updated_at: null,
            }
      );
      setFormKeyVersion((v) => v + 1);
      setFeedback("Journalwert in die Stammdaten übernommen (noch nicht gespeichert).");
    },
    []
  );

  const handleLoansMutation = useCallback(async () => {
    await refreshEconomicsFromApi(propertyId);
  }, [propertyId, refreshEconomicsFromApi]);

  const handlePropertySaved = useCallback(
    async (saved: PropertyRecord) => {
      setProperty(saved);
      setFormKeyVersion((v) => v + 1);
      await refreshEconomicsFromApi(saved.id);
      setFeedback("Objekt- & Finanzierungsdaten gespeichert und Kennzahlen aktualisiert.");
    },
    [refreshEconomicsFromApi]
  );

  const handleValuationApplied = useCallback(
    async (updatedProperty: PropertyRecord) => {
      setProperty(updatedProperty);
      setFormKeyVersion((v) => v + 1);
      await refreshEconomicsFromApi(updatedProperty.id);
    },
    [refreshEconomicsFromApi]
  );

  return (
    <div className="space-y-6">
      <KpiAndJournalBar
        summary={summary}
        economicsRow={economicsRow}
        loanDebtSum={loanDebtSum}
        loanRateSum={loanRateSum}
        refreshing={refreshing}
        onRefresh={() => void refreshEconomicsFromApi(propertyId)}
        onApplyJournalValue={handleApplyJournalValue}
      />

      {valuationMetrics && (
        <div className="grid gap-3 rounded-2xl border border-[#242E42] bg-[#111622] px-5 py-3.5 text-xs sm:grid-cols-3">
          <div>
            <span className="text-slate-400">Marktwert vs. Kaufpreis</span>
            <p
              className={`mt-0.5 font-semibold tabular-nums ${
                valuationMetrics.deltaVsPurchaseEur >= 0
                  ? "text-emerald-300"
                  : "text-rose-300"
              }`}
            >
              {valuationMetrics.deltaVsPurchaseEur >= 0 ? "+" : ""}
              {eurCompact.format(valuationMetrics.deltaVsPurchaseEur)}
            </p>
          </div>
          <div>
            <span className="text-slate-400">Geschätztes Eigenkapital</span>
            <p className="mt-0.5 font-semibold text-slate-100 tabular-nums">
              {eurCompact.format(valuationMetrics.impliedEquityEur)}
            </p>
          </div>
          <div>
            <span className="text-slate-400">Eigenkapitalquote (Marktwert)</span>
            <p className="mt-0.5 font-semibold text-amber-300 tabular-nums">
              {valuationMetrics.equityRatioPct !== null
                ? `${valuationMetrics.equityRatioPct.toFixed(1)} %`
                : "—"}
            </p>
          </div>
        </div>
      )}

      <LoansSection
        propertyId={propertyId}
        propertyName={property?.name ?? "WE 14 – Warthaer Str. 14"}
        loans={loans}
        onLoansChange={setLoans}
        onAfterMutation={handleLoansMutation}
        onFeedback={setFeedback}
      />

      <PropertyMasterForm
        key={`${property?.id ?? "new"}-${formKeyVersion}`}
        property={property}
        feedback={feedback}
        onSaved={handlePropertySaved}
        onFeedback={setFeedback}
      />

      <ValuationHistorySection
        property={property}
        onValuationApplied={handleValuationApplied}
        onFeedback={setFeedback}
      />

      <WealthProjectionSection
        yearlyRows={yearlyRows}
        simYears={simYears}
        simInterestPct={simInterestPct}
        simFollowUpInterestPct={simFollowUpInterestPct}
        simAppreciationPct={simAppreciationPct}
        vacancyPct={vacancyPct}
        annualSpecialRepaymentEur={annualSpecialRepaymentEur}
        marginalTaxRatePct={marginalTaxRatePct}
        reservePerSqmMonthEur={reservePerSqmMonthEur}
        onChangeParams={handleChangeParams}
      />
    </div>
  );
}