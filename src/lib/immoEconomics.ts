// src/lib/immoEconomics.ts

export const OPERATING_START_MONTH = "2026-08";

export type JournalEntryType = "Einnahme" | "Ausgabe";

export interface JournalEntryLike {
  booking_date: string; // YYYY-MM-DD
  entry_type: JournalEntryType;
  category: string;
  income_eur: number;
  expense_eur: number;
  retained_by_management?: boolean;
  is_non_operating?: boolean;
}

export interface OperatingWindowInput {
  entries: JournalEntryLike[];
  operatingStartMonth?: string; // Default: "2026-08"
  asOfMonth?: string; // Default: "2026-12"
  currentGrossRentMonthlyEur?: number;
  debtServiceMonthlyEur: number; // z. B. 794.00
  retainedMonthlyEur: number; // 80.00 (50 Strom + 30 Internet)
  hoaMonthlyEur: number; // 194.01
  managementFeeMonthlyEur: number; // 70.00
  bufferMonthlyEur?: number; // 100.00 wenn aktiv, sonst 0
  interestBufferMonthlyEur?: number; // Anschlusszins-Puffer
  useContractualHoaAndFee?: boolean; // true = 264,01 € als Basis gegen Teil-Ist im Journal
}

export interface OperatingWindowSummary {
  operatingStartMonth: string;
  asOfMonth: string;
  activeMonths: number;
  cashflowIncomeEur: number;
  retainedIncomeEur: number;
  operatingExpenseEur: number;
  avgOperatingExpenseMonthlyEur: number;
  contractualHoaAndFeeMonthlyEur: number;
  effectiveOpexMonthlyEur: number;
  prePayoutDeductionsMonthlyEur: number;
  debtServiceTotalEur: number;
  netCashflowPeriodEur: number;
  avgMonthlyCashflowEur: number;
  targetGrossRentMonthlyEur: number;
  expectedPayoutAtTargetMonthlyEur: number;
  shortfallVsCurrentGrossEur: number;
  excludedPurchaseCount: number;
  excludedPurchaseIncomeEur: number;
  excludedPurchaseExpenseEur: number;
}

export interface PropertyEconomicsInput {
  purchasePriceEur: number;
  furnitureEur?: number;
  brokerEur?: number;
  notaryEur?: number;
  landRegistryEur?: number;
  transferTaxEur?: number;
  initialRenovationEur?: number;
  equityInvestedEur: number;
  buildingSharePct: number;
  afaRatePct: number;
  includeIncidentalInAfa?: boolean;
  estimatedValueEur?: number | null;
  operatingIncomeEur: number;
  operatingExpenseEur: number;
  retainedByManagementIncomeEur?: number;
  nonAllocatableExpenseEur?: number;
  allocatableExpenseEur?: number;
  monthlyReserveBufferEur?: number;
  journalCapexEur?: number;
  activeMonthlyPaymentEur: number;
  remainingDebtEur: number;
}

export interface LoanSimulationInput {
  principalEur: number;
  interestRatePct: number;
  followUpInterestRatePct?: number;
  fixedUntilMonths?: number | null;
  monthlyPaymentEur: number;
  annualSpecialRepaymentEur?: number;
  months: number;
  annualAppreciationPct?: number;
  initialPropertyValueEur?: number;
  monthlyOperatingNetEur?: number;
  cumulativeOperatingCashflowEur?: number;
  equityInvestedEur?: number;
}

export interface LoanMonthPoint {
  monthIndex: number;
  interestEur: number;
  principalRepaidEur: number;
  isPostFixedRate: boolean;
  remainingDebtEur: number;
  estimatedValueEur: number | null;
  netWorthEur: number | null;
  cumulativeCashflowEur: number | null;
}

export interface PropertyEconomicsSummary {
  totalAcquisitionCostEur: number;
  incidentalPurchaseCostEur: number;
  afaBaseEur: number;
  annualAfaEstimateEur: number;
  monthlyAfaEstimateEur: number;
  operatingIncomeCashflowEur: number;
  retainedByManagementIncomeEur: number;
  operatingNetEur: number;
  monthlyCashflowAfterDebtEur: number;
  annualCashflowAfterDebtEur: number;
  cashOnCashPct: number | null;
  netEquityValueEur: number | null;
  loanToValuePct: number | null;
  totalCashInvestedWithCapexEur: number;
  cashBreakEvenMonths: number | null;
  breakEvenRentCashflowEur: number;
  breakEvenRentWithBufferEur: number;
  requiredRentDeltaEur: number;
  requiredRentDeltaWithBufferEur: number;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function nonNeg(value: number | null | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.max(0, value);
}

function monthKey(dateStr: string): string {
  return dateStr.slice(0, 7);
}

export function countMonthsInclusive(startYm: string, endYm: string): number {
  const [sy, sm] = startYm.split("-").map(Number);
  const [ey, em] = endYm.split("-").map(Number);
  if (!sy || !sm || !ey || !em) return 1;
  return Math.max(1, (ey - sy) * 12 + (em - sm) + 1);
}

function elapsedMonths(startIso: string | null | undefined, asOf: Date): number {
  if (!startIso) return 0;
  const start = new Date(startIso);
  if (Number.isNaN(start.getTime())) return 0;
  const diff =
    (asOf.getUTCFullYear() - start.getUTCFullYear()) * 12 +
    (asOf.getUTCMonth() - start.getUTCMonth());
  return Math.max(0, diff);
}

export function computeOperatingEconomics(
  input: OperatingWindowInput
): OperatingWindowSummary {
  const startYm = input.operatingStartMonth ?? OPERATING_START_MONTH;
  const endYm = input.asOfMonth ?? "2026-12";
  const activeMonths = countMonthsInclusive(startYm, endYm);

  const purchaseEntries = input.entries.filter((e) => {
    const ym = monthKey(e.booking_date);
    return ym < startYm || Boolean(e.is_non_operating);
  });

  const operatingEntries = input.entries.filter((e) => {
    const ym = monthKey(e.booking_date);
    return ym >= startYm && ym <= endYm && !e.is_non_operating;
  });

  const cashflowIncomeEur = operatingEntries
    .filter((e) => e.entry_type === "Einnahme" && !e.retained_by_management)
    .reduce((sum, e) => sum + Number(e.income_eur || 0), 0);

  const retainedIncomeEur = operatingEntries
    .filter(
      (e) => e.entry_type === "Einnahme" && Boolean(e.retained_by_management)
    )
    .reduce((sum, e) => sum + Number(e.income_eur || 0), 0);

  const operatingExpenseEur = operatingEntries
    .filter((e) => e.entry_type === "Ausgabe")
    .reduce((sum, e) => sum + Number(e.expense_eur || 0), 0);

  const hoaMonthly = nonNeg(input.hoaMonthlyEur);
  const mgmtMonthly = nonNeg(input.managementFeeMonthlyEur);
  const retainedMonthly = nonNeg(input.retainedMonthlyEur);
  const debtServiceMonthly = nonNeg(input.debtServiceMonthlyEur);
  const bufferMonthly = nonNeg(input.bufferMonthlyEur);
  const interestBufferMonthly = nonNeg(input.interestBufferMonthlyEur);

  const contractualHoaAndFeeMonthlyEur = round2(hoaMonthly + mgmtMonthly);
  const avgOperatingExpenseMonthlyEur = operatingExpenseEur / activeMonths;

  // Verhindert Verzerrung durch Nullmonate oder Teil-Ist im Journal.
  const effectiveOpexMonthlyEur = input.useContractualHoaAndFee
    ? Math.max(avgOperatingExpenseMonthlyEur, contractualHoaAndFeeMonthlyEur)
    : avgOperatingExpenseMonthlyEur;

  const prePayoutDeductionsMonthlyEur = round2(
    retainedMonthly + contractualHoaAndFeeMonthlyEur
  );

  const targetGrossRentMonthlyEur =
    debtServiceMonthly +
    effectiveOpexMonthlyEur +
    bufferMonthly +
    interestBufferMonthly +
    (input.useContractualHoaAndFee
      ? retainedMonthly
      : prePayoutDeductionsMonthlyEur);

  const expectedPayoutAtTargetMonthlyEur =
    targetGrossRentMonthlyEur - prePayoutDeductionsMonthlyEur;

  const debtServiceTotalEur = debtServiceMonthly * activeMonths;
  const netCashflowPeriodEur =
    cashflowIncomeEur - operatingExpenseEur - debtServiceTotalEur;

  const currentGrossRent = nonNeg(input.currentGrossRentMonthlyEur ?? 930);

  const excludedPurchaseIncomeEur = purchaseEntries
    .filter((e) => e.entry_type === "Einnahme")
    .reduce((sum, e) => sum + Number(e.income_eur || 0), 0);

  const excludedPurchaseExpenseEur = purchaseEntries
    .filter((e) => e.entry_type === "Ausgabe")
    .reduce((sum, e) => sum + Number(e.expense_eur || 0), 0);

  return {
    operatingStartMonth: startYm,
    asOfMonth: endYm,
    activeMonths,
    cashflowIncomeEur: round2(cashflowIncomeEur),
    retainedIncomeEur: round2(retainedIncomeEur),
    operatingExpenseEur: round2(operatingExpenseEur),
    avgOperatingExpenseMonthlyEur: round2(avgOperatingExpenseMonthlyEur),
    contractualHoaAndFeeMonthlyEur,
    effectiveOpexMonthlyEur: round2(effectiveOpexMonthlyEur),
    prePayoutDeductionsMonthlyEur,
    debtServiceTotalEur: round2(debtServiceTotalEur),
    netCashflowPeriodEur: round2(netCashflowPeriodEur),
    avgMonthlyCashflowEur: round2(netCashflowPeriodEur / activeMonths),
    targetGrossRentMonthlyEur: round2(targetGrossRentMonthlyEur),
    expectedPayoutAtTargetMonthlyEur: round2(
      expectedPayoutAtTargetMonthlyEur
    ),
    shortfallVsCurrentGrossEur: round2(
      targetGrossRentMonthlyEur - currentGrossRent
    ),
    excludedPurchaseCount: purchaseEntries.length,
    excludedPurchaseIncomeEur: round2(excludedPurchaseIncomeEur),
    excludedPurchaseExpenseEur: round2(excludedPurchaseExpenseEur),
  };
}

export function calculateAmortizedDebtAsOf(params: {
  principalEur: number;
  fallbackRemainingDebtEur: number;
  interestRatePct: number;
  monthlyPaymentEur: number;
  startDateIso?: string | null;
  asOfDate?: Date;
}): number {
  const principal = nonNeg(params.principalEur);
  const fallback = nonNeg(params.fallbackRemainingDebtEur);
  const payment = nonNeg(params.monthlyPaymentEur);
  const months = elapsedMonths(params.startDateIso, params.asOfDate ?? new Date());

  if (principal <= 0 || payment <= 0 || months <= 0) {
    return fallback > 0 ? fallback : principal;
  }

  const monthlyRate = nonNeg(params.interestRatePct) / 100 / 12;
  let debt = principal;

  for (let i = 0; i < months; i++) {
    const interest = debt * monthlyRate;
    const principalRepaid = Math.max(0, payment - interest);
    debt = Math.max(0, debt - principalRepaid);
    if (debt === 0) break;
  }

  return round2(Math.min(debt, fallback > 0 ? fallback : debt));
}

export function calculatePropertyEconomics(
  input: PropertyEconomicsInput
): PropertyEconomicsSummary {
  const purchasePrice = nonNeg(input.purchasePriceEur);
  const furnitureEur = nonNeg(input.furnitureEur);
  const buildingPurchasePriceEur = Math.max(0, purchasePrice - furnitureEur);

  const broker = nonNeg(input.brokerEur);
  const notary = nonNeg(input.notaryEur);
  const landRegistry = nonNeg(input.landRegistryEur);
  const transferTax = nonNeg(input.transferTaxEur);
  const initialRenovation = nonNeg(input.initialRenovationEur);
  const journalCapex = nonNeg(input.journalCapexEur);

  const incidentalPurchaseCostEur = round2(
    broker + notary + landRegistry + transferTax + initialRenovation
  );
  const totalAcquisitionCostEur = round2(
    purchasePrice + incidentalPurchaseCostEur
  );

  const buildingShare = Math.min(100, Math.max(0, input.buildingSharePct)) / 100;
  const afaRate = Math.min(100, Math.max(0, input.afaRatePct)) / 100;

  const afaSourceEur = input.includeIncidentalInAfa
    ? Math.max(0, totalAcquisitionCostEur - furnitureEur)
    : buildingPurchasePriceEur;
  const afaBaseEur = round2(afaSourceEur * buildingShare);
  const annualAfaEstimateEur = round2(afaBaseEur * afaRate);
  const monthlyAfaEstimateEur = round2(annualAfaEstimateEur / 12);

  const retainedByManagementIncome = nonNeg(input.retainedByManagementIncomeEur);
  const rawOperatingIncome = Number.isFinite(input.operatingIncomeEur)
    ? input.operatingIncomeEur
    : 0;
  // Einbehaltene Abschläge (z. B. Strom/Internet) aus dem Auszahlungs-Cashflow heraushalten.
  const operatingIncomeCashflow = round2(
    Math.max(0, rawOperatingIncome - retainedByManagementIncome)
  );
  const operatingExpense = nonNeg(input.operatingExpenseEur);
  const nonAllocatableExpense = nonNeg(input.nonAllocatableExpenseEur);
  const allocatableExpense = nonNeg(input.allocatableExpenseEur);
  const monthlyReserveBuffer = nonNeg(input.monthlyReserveBufferEur);

  const operatingNetEur = round2(operatingIncomeCashflow - operatingExpense);
  const monthlyRate = nonNeg(input.activeMonthlyPaymentEur);
  const monthlyCashflowAfterDebtEur = round2(operatingNetEur - monthlyRate);
  const annualCashflowAfterDebtEur = round2(monthlyCashflowAfterDebtEur * 12);

  const effectiveExpenseForBreakEven =
    nonAllocatableExpense > 0 || allocatableExpense > 0
      ? nonAllocatableExpense + allocatableExpense
      : operatingExpense;

  const breakEvenRentCashflowEur = round2(
    effectiveExpenseForBreakEven + monthlyRate
  );
  const breakEvenRentWithBufferEur = round2(
    breakEvenRentCashflowEur + monthlyReserveBuffer
  );

  const requiredRentDeltaEur = round2(
    Math.max(0, breakEvenRentCashflowEur - operatingIncomeCashflow)
  );
  const requiredRentDeltaWithBufferEur = round2(
    Math.max(0, breakEvenRentWithBufferEur - operatingIncomeCashflow)
  );

  const equity = nonNeg(input.equityInvestedEur);
  const cashOnCashPct =
    equity > 0 ? round2((annualCashflowAfterDebtEur / equity) * 100) : null;

  const debt = nonNeg(input.remainingDebtEur);
  const hasEstimatedValue =
    typeof input.estimatedValueEur === "number" &&
    Number.isFinite(input.estimatedValueEur);
  const estimatedValue = hasEstimatedValue
    ? Math.max(0, input.estimatedValueEur!)
    : null;

  const netEquityValueEur =
    estimatedValue !== null ? round2(estimatedValue - debt) : null;
  const loanToValuePct =
    estimatedValue !== null && estimatedValue > 0
      ? round2((debt / estimatedValue) * 100)
      : null;

  const totalCashInvestedWithCapexEur = round2(equity + journalCapex);

  let cashBreakEvenMonths: number | null = null;
  if (totalCashInvestedWithCapexEur <= 0) {
    cashBreakEvenMonths = 0;
  } else if (monthlyCashflowAfterDebtEur > 0) {
    cashBreakEvenMonths = Math.ceil(
      totalCashInvestedWithCapexEur / monthlyCashflowAfterDebtEur
    );
  }

  return {
    totalAcquisitionCostEur,
    incidentalPurchaseCostEur,
    afaBaseEur,
    annualAfaEstimateEur,
    monthlyAfaEstimateEur,
    operatingIncomeCashflowEur: operatingIncomeCashflow,
    retainedByManagementIncomeEur: round2(retainedByManagementIncome),
    operatingNetEur,
    monthlyCashflowAfterDebtEur,
    annualCashflowAfterDebtEur,
    cashOnCashPct,
    netEquityValueEur,
    loanToValuePct,
    totalCashInvestedWithCapexEur,
    cashBreakEvenMonths,
    breakEvenRentCashflowEur,
    breakEvenRentWithBufferEur,
    requiredRentDeltaEur,
    requiredRentDeltaWithBufferEur,
  };
}

export function simulateLoanAndWealthTrajectory(
  input: LoanSimulationInput
): LoanMonthPoint[] {
  const months = Math.max(1, Math.min(600, Math.floor(input.months)));
  const initialAnnualRate = nonNeg(input.interestRatePct) / 100;
  const followUpAnnualRate =
    typeof input.followUpInterestRatePct === "number" &&
    Number.isFinite(input.followUpInterestRatePct)
      ? nonNeg(input.followUpInterestRatePct) / 100
      : initialAnnualRate;
  const fixedUntilMonths =
    typeof input.fixedUntilMonths === "number" &&
    Number.isFinite(input.fixedUntilMonths)
      ? Math.max(0, Math.floor(input.fixedUntilMonths))
      : null;
  const payment = nonNeg(input.monthlyPaymentEur);
  const annualSpecialRepayment = nonNeg(input.annualSpecialRepaymentEur);

  let debt = nonNeg(input.principalEur);
  const hasValue =
    typeof input.initialPropertyValueEur === "number" &&
    Number.isFinite(input.initialPropertyValueEur);
  let rawValue = hasValue ? Math.max(0, input.initialPropertyValueEur!) : null;
  const annualAppreciation = (input.annualAppreciationPct ?? 0) / 100;
  const monthlyAppreciation = Math.pow(1 + annualAppreciation, 1 / 12) - 1;

  const hasCashflow =
    typeof input.monthlyOperatingNetEur === "number" &&
    Number.isFinite(input.monthlyOperatingNetEur);
  let cumCashflow =
    typeof input.cumulativeOperatingCashflowEur === "number" &&
    Number.isFinite(input.cumulativeOperatingCashflowEur)
      ? input.cumulativeOperatingCashflowEur
      : hasCashflow
        ? -nonNeg(input.equityInvestedEur)
        : null;

  const points: LoanMonthPoint[] = [];

  for (let m = 1; m <= months; m++) {
    const isPostFixedRate =
      fixedUntilMonths !== null && fixedUntilMonths > 0 && m > fixedUntilMonths;
    const monthlyRate =
      (isPostFixedRate ? followUpAnnualRate : initialAnnualRate) / 12;

    const interestEur = round2(debt * monthlyRate);
    const rawPrincipal = Math.max(0, payment - interestEur);
    const specialRepayment =
      m % 12 === 0 && annualSpecialRepayment > 0
        ? Math.min(Math.max(0, debt - rawPrincipal), annualSpecialRepayment)
        : 0;
    const principalRepaidEur = round2(
      Math.min(debt, rawPrincipal + specialRepayment)
    );
    const actualOutflow = round2(interestEur + principalRepaidEur);
    debt = round2(Math.max(0, debt - principalRepaidEur));

    if (rawValue !== null) {
      rawValue = rawValue * (1 + monthlyAppreciation);
    }

    if (cumCashflow !== null && hasCashflow) {
      cumCashflow = round2(
        cumCashflow + (input.monthlyOperatingNetEur! - actualOutflow)
      );
    }

    const roundedValue = rawValue !== null ? round2(rawValue) : null;

    points.push({
      monthIndex: m,
      interestEur,
      principalRepaidEur,
      isPostFixedRate,
      remainingDebtEur: debt,
      estimatedValueEur: roundedValue,
      netWorthEur: roundedValue !== null ? round2(roundedValue - debt) : null,
      cumulativeCashflowEur: cumCashflow,
    });
  }

  return points;
}