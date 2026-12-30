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
  furniture_eur?: number | null;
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
  operating_months?: number;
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

function toFiniteNumber(value: unknown, fallback = 0): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : fallback;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

function normalizeEconomicsRow(row: EconomicsViewRow | null): EconomicsViewRow | null {
  if (!row) return null;
  const rawIncome = toFiniteNumber(row.operating_income_eur);
  const rawExpense = toFiniteNumber(row.operating_expense_eur);
  const income = rawIncome > 25000 ? rawIncome / 12 : rawIncome;
  const expense = rawExpense > 25000 ? rawExpense / 12 : rawExpense;
  return {
    ...row,
    operating_income_eur: income,
    operating_expense_eur: expense,
    operating_net_eur: income - expense,
    journal_capex_eur: toFiniteNumber(row.journal_capex_eur),
    active_monthly_payment_eur: toFiniteNumber(row.active_monthly_payment_eur),
    remaining_debt_eur: toFiniteNumber(row.remaining_debt_eur),
  };
}

function inferOperatingMonths(
  row: EconomicsViewRow | null,
  purchaseDate: string | null | undefined,
  asOfDate: Date
): number {
  if (
    row &&
    typeof row.operating_months === "number" &&
    Number.isFinite(row.operating_months) &&
    row.operating_months > 0
  ) {
    return row.operating_months;
  }
  if (!purchaseDate) return 5;
  const start = new Date(purchaseDate);
  if (Number.isNaN(start.getTime())) return 5;
  const monthsElapsed =
    (asOfDate.getUTCFullYear() - start.getUTCFullYear()) * 12 +
    (asOfDate.getUTCMonth() - start.getUTCMonth()) +
    1;
  return Math.max(1, monthsElapsed);
}

export function EconomicsClient({
  initialProperty,
  initialEconomics,
  loans: initialLoans,
}: Props) {
  const [property, setProperty] = useState<PropertyRecord | null>(initialProperty);
  const [economicsRow, setEconomicsRow] = useState<EconomicsViewRow | null>(() =>
    normalizeEconomicsRow(initialEconomics)
  );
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

        const nextLoans = Array.isArray(data.loans) ? (data.loans as LoanRecord[]) : null;
        if (nextLoans) {
          const activeRate = nextLoans
            .filter((l) => l.is_active)
            .reduce((s, l) => s + toFiniteNumber(l.monthly_payment_eur), 0);

          if (matched) {
            const months = inferOperatingMonths(
              matched,
              matchedProp?.purchase_date ?? property?.purchase_date,
              new Date()
            );
            const rawInc = toFiniteNumber(matched.operating_income_eur);
            const rawExp = toFiniteNumber(matched.operating_expense_eur);
            const monthlyInc = rawInc > 25000 ? rawInc / 12 : rawInc / months;
            const monthlyExp = rawExp > 25000 ? rawExp / 12 : rawExp / months;
            setEconomicsRow({
              ...matched,
              operating_months: months,
              operating_income_eur: monthlyInc,
              operating_expense_eur: monthlyExp,
              operating_net_eur: monthlyInc - monthlyExp,
              active_monthly_payment_eur: activeRate,
            });
          }
          setLoans(nextLoans);
        } else if (matched) {
          setEconomicsRow(normalizeEconomicsRow(matched));
        }
      } finally {
        setRefreshing(false);
      }
    },
    [propertyId, property?.purchase_date]
  );

  const activeLoans = useMemo(() => loans.filter((l) => l.is_active), [loans]);
  const debtSourceLoans = activeLoans.length > 0 ? activeLoans : loans;

  const loanRateSum = useMemo(
    () => activeLoans.reduce((s, l) => s + toFiniteNumber(l.monthly_payment_eur), 0),
    [activeLoans]
  );

  const loanDebtSum = useMemo(
    () =>
      debtSourceLoans.reduce(
        (s, l) => s + toFiniteNumber(l.remaining_debt_eur ?? l.principal_eur),
        0
      ),
    [debtSourceLoans]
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

  const operatingMonths = useMemo(
    () => inferOperatingMonths(economicsRow, property?.purchase_date, new Date()),
    [economicsRow, property?.purchase_date]
  );

  const monthlyOpIncome =
    toFiniteNumber(economicsRow?.operating_income_eur) * (1 - vacancyPct / 100);
  const monthlyOpExpense = toFiniteNumber(economicsRow?.operating_expense_eur);
  const journalCapexEur = toFiniteNumber(economicsRow?.journal_capex_eur);

  const summary = useMemo(
    () =>
      calculatePropertyEconomics({
        purchasePriceEur: toFiniteNumber(property?.purchase_price_eur),
        furnitureEur: toFiniteNumber(property?.furniture_eur),
        brokerEur: toFiniteNumber(property?.broker_eur),
        notaryEur: toFiniteNumber(property?.notary_eur),
        landRegistryEur: toFiniteNumber(property?.land_registry_eur),
        transferTaxEur: toFiniteNumber(property?.transfer_tax_eur),
        initialRenovationEur: toFiniteNumber(property?.initial_renovation_eur),
        equityInvestedEur: toFiniteNumber(property?.equity_invested_eur),
        buildingSharePct: toFiniteNumber(property?.building_share_pct, 80),
        afaRatePct: toFiniteNumber(property?.afa_rate_pct, 2),
        estimatedValueEur: property?.estimated_value_eur ?? null,
        operatingIncomeEur: monthlyOpIncome,
        operatingExpenseEur: monthlyOpExpense,
        journalCapexEur,
        activeMonthlyPaymentEur: loanRateSum,
        remainingDebtEur: loanDebtSum,
      }),
    [
      property,
      monthlyOpIncome,
      monthlyOpExpense,
      journalCapexEur,
      loanRateSum,
      loanDebtSum,
    ]
  );

  const valuationMetrics = useMemo(() => {
    if (!property || property.estimated_value_eur == null) return null;
    const est = toFiniteNumber(property.estimated_value_eur);
    const deltaVsPurchaseEur = est - toFiniteNumber(property.purchase_price_eur);
    const impliedEquityEur = est - loanDebtSum;
    const equityRatioPct = est > 0 ? (impliedEquityEur / est) * 100 : null;
    return { est, deltaVsPurchaseEur, impliedEquityEur, equityRatioPct };
  }, [property, loanDebtSum]);

  const yearlyRows = useMemo<YearlyRow[]>(() => {
    const months = simYears * 12;
    const baseValue = toFiniteNumber(
      property?.estimated_value_eur ?? property?.purchase_price_eur
    );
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
      equityInvestedEur: toFiniteNumber(property?.equity_invested_eur),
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
              furniture_eur: 0,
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
    <div className="space-y-6" data-operating-months={operatingMonths}>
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