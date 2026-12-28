import type { ImmoJournalRow } from "@/lib/immoExport";

export type MonthlySummary = {
  month: string; // YYYY-MM
  incomeCents: number;
  expenseCents: number;
  netCents: number;
  allocatableExpenseCents: number;
  openCents: number;
};

export type YearlySummary = {
  year: string;
  incomeCents: number;
  expenseCents: number;
  netCents: number;
  allocatableExpenseCents: number;
  openCents: number;
  expenseRatioPct: number;
};

export function groupByMonth(rows: ImmoJournalRow[], year?: string): MonthlySummary[] {
  const map = new Map<string, MonthlySummary>();

  for (const row of rows) {
    const month = row.entry_date.slice(0, 7);
    if (year && !month.startsWith(`${year}-`)) continue;

    const current = map.get(month) ?? {
      month,
      incomeCents: 0,
      expenseCents: 0,
      netCents: 0,
      allocatableExpenseCents: 0,
      openCents: 0,
    };

    const absAmount = Math.abs(row.amount_cents);
    if (row.entry_type === "income") {
      current.incomeCents += absAmount;
    } else {
      current.expenseCents += absAmount;
      if (row.allocatable) {
        current.allocatableExpenseCents += absAmount;
      }
    }

    if (row.status === "open") {
      current.openCents += absAmount;
    }

    current.netCents = current.incomeCents - current.expenseCents;
    map.set(month, current);
  }

  return Array.from(map.values()).sort((a, b) => a.month.localeCompare(b.month));
}

export function groupByYear(rows: ImmoJournalRow[]): YearlySummary[] {
  const map = new Map<string, YearlySummary>();

  for (const row of rows) {
    const year = row.entry_date.slice(0, 4);
    const current = map.get(year) ?? {
      year,
      incomeCents: 0,
      expenseCents: 0,
      netCents: 0,
      allocatableExpenseCents: 0,
      openCents: 0,
      expenseRatioPct: 0,
    };

    const absAmount = Math.abs(row.amount_cents);
    if (row.entry_type === "income") {
      current.incomeCents += absAmount;
    } else {
      current.expenseCents += absAmount;
      if (row.allocatable) {
        current.allocatableExpenseCents += absAmount;
      }
    }

    if (row.status === "open") {
      current.openCents += absAmount;
    }

    current.netCents = current.incomeCents - current.expenseCents;
    current.expenseRatioPct =
      current.incomeCents > 0
        ? Math.round((current.expenseCents / current.incomeCents) * 1000) / 10
        : current.expenseCents > 0
          ? 100
          : 0;

    map.set(year, current);
  }

  return Array.from(map.values()).sort((a, b) => b.year.localeCompare(a.year));
}