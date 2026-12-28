import type { ImmoJournalRow } from "@/lib/immoExport";
import {
  getLoanPaymentCentsForMonth,
  type LoanSchedule,
} from "@/lib/immoLoanSchedules";

export type MonthlySummary = {
  month: string; // YYYY-MM
  incomeCents: number;
  expenseCents: number;
  loanPaymentCents: number;
  totalOutflowCents: number;
  netCents: number;
  /** Positiv = Überschuss (grün), Negativ = Zuschussbedarf (rot) */
  ownContributionCents: number;
  allocatableExpenseCents: number;
  openCents: number;
};

export type YearlySummary = {
  year: string;
  incomeCents: number;
  expenseCents: number;
  loanPaymentCents: number;
  totalOutflowCents: number;
  netCents: number;
  ownContributionCents: number;
  allocatableExpenseCents: number;
  openCents: number;
  expenseRatioPct: number;
};

export type ContributionSnapshot = {
  currentMonth: string;
  currentMonthOwnContributionCents: number;
  currentMonthNetCents: number;
  avg3MonthOwnContributionCents: number;
  yearOwnContributionCents: number;
  yearSurplusCents: number;
  yearDeficitCents: number;
  activeMonthsCount: number;
};

export interface AnalyticsOptions {
  loanSchedules?: LoanSchedule[];
  /** Optional: Puffer-/Rücklagenbuchungen aus dem Eigenbeitrag ausklammern */
  excludeBufferFromContribution?: boolean;
}

function isBufferRow(row: ImmoJournalRow): boolean {
  const note = (row.notes ?? "").toLowerCase();
  const category = (row.category ?? "").toLowerCase();
  return (
    note.includes("[puffer]") ||
    note.includes("puffer für kleinstausgaben") ||
    category.includes("puffer")
  );
}

export function groupByMonth(
  rows: ImmoJournalRow[],
  year?: string,
  options: AnalyticsOptions = {}
): MonthlySummary[] {
  const schedules = options.loanSchedules ?? [];
  const excludeBuffer = options.excludeBufferFromContribution ?? false;
  const map = new Map<string, MonthlySummary>();

  for (const row of rows) {
    const month = row.entry_date.slice(0, 7);
    if (year && !month.startsWith(`${year}-`)) continue;

    const loanCents = getLoanPaymentCentsForMonth(schedules, month);
    const current = map.get(month) ?? {
      month,
      incomeCents: 0,
      expenseCents: 0,
      loanPaymentCents: loanCents,
      totalOutflowCents: loanCents,
      netCents: -loanCents,
      ownContributionCents: -loanCents,
      allocatableExpenseCents: 0,
      openCents: 0,
    };

    const absAmount = Math.abs(row.amount_cents);
    const isBuffer = excludeBuffer && isBufferRow(row);

    if (row.entry_type === "income") {
      current.incomeCents += absAmount;
    } else {
      if (!isBuffer) {
        current.expenseCents += absAmount;
      }
      if (row.allocatable) {
        current.allocatableExpenseCents += absAmount;
      }
    }

    if (row.status === "open") {
      current.openCents += absAmount;
    }

    current.loanPaymentCents = loanCents;
    current.totalOutflowCents = current.expenseCents + current.loanPaymentCents;
    current.netCents = current.incomeCents - current.totalOutflowCents;
    current.ownContributionCents = current.netCents;
    map.set(month, current);
  }

  return Array.from(map.values()).sort((a, b) => a.month.localeCompare(b.month));
}

export function groupByYear(
  rows: ImmoJournalRow[],
  options: AnalyticsOptions = {}
): YearlySummary[] {
  const byMonth = groupByMonth(rows, undefined, options);
  const map = new Map<string, YearlySummary>();

  for (const m of byMonth) {
    const year = m.month.slice(0, 4);
    const current = map.get(year) ?? {
      year,
      incomeCents: 0,
      expenseCents: 0,
      loanPaymentCents: 0,
      totalOutflowCents: 0,
      netCents: 0,
      ownContributionCents: 0,
      allocatableExpenseCents: 0,
      openCents: 0,
      expenseRatioPct: 0,
    };

    current.incomeCents += m.incomeCents;
    current.expenseCents += m.expenseCents;
    current.loanPaymentCents += m.loanPaymentCents;
    current.totalOutflowCents += m.totalOutflowCents;
    current.allocatableExpenseCents += m.allocatableExpenseCents;
    current.openCents += m.openCents;
    current.netCents = current.incomeCents - current.totalOutflowCents;
    current.ownContributionCents = current.netCents;
    current.expenseRatioPct =
      current.incomeCents > 0
        ? Math.round((current.totalOutflowCents / current.incomeCents) * 1000) / 10
        : current.totalOutflowCents > 0
          ? 100
          : 0;

    map.set(year, current);
  }

  return Array.from(map.values()).sort((a, b) => b.year.localeCompare(a.year));
}

export function computeContributionSnapshot(
  rows: ImmoJournalRow[],
  selectedYear: string,
  referenceMonth = new Date().toISOString().slice(0, 7),
  options: AnalyticsOptions = {}
): ContributionSnapshot {
  const allMonths = groupByMonth(rows, undefined, options);
  const yearMonths = allMonths.filter((m) => m.month.startsWith(`${selectedYear}-`));
  const monthLoan = getLoanPaymentCentsForMonth(
    options.loanSchedules ?? [],
    referenceMonth
  );

  const currentEntry =
    allMonths.find((m) => m.month === referenceMonth) ??
    yearMonths[yearMonths.length - 1] ?? {
      month: referenceMonth,
      incomeCents: 0,
      expenseCents: 0,
      loanPaymentCents: monthLoan,
      totalOutflowCents: monthLoan,
      netCents: -monthLoan,
      ownContributionCents: -monthLoan,
      allocatableExpenseCents: 0,
      openCents: 0,
    };

  const recentThree = allMonths.slice(-3);
  const avg3MonthOwnContributionCents =
    recentThree.length > 0
      ? Math.round(
          recentThree.reduce((sum, m) => sum + m.ownContributionCents, 0) /
            recentThree.length
        )
      : 0;

  const yearIncome = yearMonths.reduce((sum, m) => sum + m.incomeCents, 0);
  const yearOutflow = yearMonths.reduce((sum, m) => sum + m.totalOutflowCents, 0);
  const yearNet = yearIncome - yearOutflow;

  return {
    currentMonth: currentEntry.month,
    currentMonthOwnContributionCents: currentEntry.ownContributionCents,
    currentMonthNetCents: currentEntry.netCents,
    avg3MonthOwnContributionCents,
    yearOwnContributionCents: yearNet,
    yearSurplusCents: Math.max(0, yearNet),
    yearDeficitCents: Math.max(0, -yearNet),
    activeMonthsCount: yearMonths.length,
  };
}