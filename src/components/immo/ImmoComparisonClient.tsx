"use client";

import { useMemo, useState } from "react";
import {
  computeContributionSnapshot,
  groupByMonth,
  groupByYear,
} from "@/lib/immoAnalytics";
import type { ImmoJournalRow } from "@/lib/immoExport";
import type { LoanSchedule } from "@/lib/immoLoanSchedules";

const eur = new Intl.NumberFormat("de-DE", {
  style: "currency",
  currency: "EUR",
});

function formatSignedEur(cents: number): string {
  if (cents === 0) return eur.format(0);
  return `${cents > 0 ? "+" : ""}${eur.format(cents / 100)}`;
}

export function ImmoComparisonClient({
  rows,
  loanSchedules,
}: {
  rows: ImmoJournalRow[];
  loanSchedules: LoanSchedule[];
}) {
  const years = useMemo(() => {
    const set = new Set(rows.map((r) => r.entry_date.slice(0, 4)));
    const list = Array.from(set).sort((a, b) => b.localeCompare(a));
    return list.length > 0 ? list : [String(new Date().getFullYear())];
  }, [rows]);

  const [selectedYear, setSelectedYear] = useState<string>(years[0]);

  const analyticsOptions = useMemo(
    () => ({ loanSchedules }),
    [loanSchedules]
  );

  const yearlySummaries = useMemo(
    () => groupByYear(rows, analyticsOptions),
    [rows, analyticsOptions]
  );
  const monthlySummaries = useMemo(
    () => groupByMonth(rows, selectedYear, analyticsOptions),
    [rows, selectedYear, analyticsOptions]
  );
  const contribution = useMemo(
    () => computeContributionSnapshot(rows, selectedYear, undefined, analyticsOptions),
    [rows, selectedYear, analyticsOptions]
  );

  const exportUrl = (format: "csv" | "datev") => {
    const params = new URLSearchParams({ format });
    if (selectedYear) params.set("year", selectedYear);
    return `/api/immo/journal/export?${params.toString()}`;
  };

  const maxMonthBar = useMemo(
    () =>
      Math.max(
        1,
        ...monthlySummaries.map((m) =>
          Math.max(m.incomeCents, m.totalOutflowCents, Math.abs(m.ownContributionCents))
        )
      ),
    [monthlySummaries]
  );

  const currentIsPositive = contribution.currentMonthOwnContributionCents > 0;
  const currentIsNegative = contribution.currentMonthOwnContributionCents < 0;

  const avg3IsPositive = contribution.avg3MonthOwnContributionCents > 0;
  const avg3IsNegative = contribution.avg3MonthOwnContributionCents < 0;

  const yearIsPositive = contribution.yearOwnContributionCents > 0;
  const yearIsNegative = contribution.yearOwnContributionCents < 0;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-3">
        <div
          className={`rounded-3xl border p-5 ${
            currentIsNegative
              ? "border-red-500/50 bg-[#1B1215]"
              : currentIsPositive
                ? "border-emerald-500/45 bg-[#101B16]"
                : "border-[#242E42] bg-[#111622]"
          }`}
        >
          <div
            className={`text-xs font-semibold uppercase tracking-wider ${
              currentIsNegative
                ? "text-red-300"
                : currentIsPositive
                  ? "text-emerald-300"
                  : "text-slate-400"
            }`}
          >
            Aktueller Eigenbeitrag ({contribution.currentMonth})
          </div>
          <div
            className={`mt-2 text-3xl font-bold tracking-tight tabular-nums ${
              currentIsNegative
                ? "text-red-400"
                : currentIsPositive
                  ? "text-emerald-400"
                  : "text-slate-100"
            }`}
          >
            {formatSignedEur(contribution.currentMonthOwnContributionCents)}
          </div>
          <div className="mt-1.5 text-xs text-slate-400 tabular-nums">
            {currentIsNegative
              ? "Zuschussbedarf aus eigenen Mitteln"
              : currentIsPositive
                ? "Überschuss nach Ausgaben & Darlehen"
                : "Ausgeglichen"}
          </div>
        </div>

        <div
          className={`rounded-3xl border p-5 ${
            avg3IsNegative
              ? "border-red-500/40 bg-[#111622]"
              : avg3IsPositive
                ? "border-emerald-500/40 bg-[#111622]"
                : "border-[#242E42] bg-[#111622]"
          }`}
        >
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Ø Eigenbeitrag (letzte 3 Monate)
          </div>
          <div
            className={`mt-2 text-3xl font-bold tracking-tight tabular-nums ${
              avg3IsNegative
                ? "text-red-400"
                : avg3IsPositive
                  ? "text-emerald-400"
                  : "text-slate-100"
            }`}
          >
            {formatSignedEur(contribution.avg3MonthOwnContributionCents)}
          </div>
          <div className="mt-1.5 text-xs text-slate-400">
            Glättet einzelne Reparatur-, Notar- oder Darlehensspitzen
          </div>
        </div>

        <div className="rounded-3xl border border-[#242E42] bg-[#111622] p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Jahresbilanz {selectedYear}
          </div>
          <div
            className={`mt-2 text-3xl font-bold tracking-tight tabular-nums ${
              yearIsNegative
                ? "text-red-400"
                : yearIsPositive
                  ? "text-emerald-400"
                  : "text-slate-100"
            }`}
          >
            {formatSignedEur(contribution.yearOwnContributionCents)}
          </div>
          <div className="mt-1.5 text-xs text-slate-400 tabular-nums">
            {yearIsNegative
              ? "Kumulierter Zuschussbedarf im Jahr"
              : yearIsPositive
                ? "Netto-Überschuss im Jahr"
                : "Ausgeglichen"}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#242E42] bg-[#111622] px-4 py-3">
        <div className="flex items-center gap-2">
          <label htmlFor="immo-year" className="text-xs font-semibold text-slate-400">
            Jahr
          </label>
          <select
            id="immo-year"
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
            className="rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-1.5 text-sm font-medium text-slate-100 focus:border-amber-400 focus:outline-none"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={exportUrl("csv")}
            className="rounded-xl border border-[#242E42] bg-[#0B0F17] px-3.5 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-amber-400/50 hover:bg-[#171E2E]"
          >
            CSV Export
          </a>
          <a
            href={exportUrl("datev")}
            className="rounded-xl bg-amber-400 px-3.5 py-1.5 text-xs font-semibold text-[#111622] transition hover:bg-amber-300"
          >
            DATEV-CSV Export
          </a>
        </div>
      </div>

      <section className="overflow-hidden rounded-3xl border border-[#242E42] bg-[#111622]">
        <div className="flex items-center justify-between border-b border-[#242E42] px-5 py-4">
          <h3 className="text-sm font-semibold text-slate-100">
            Monatlicher Eigenbeitrag & Cashflow ({selectedYear})
          </h3>
          <div className="flex items-center gap-2 text-[11px] font-semibold">
            <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-emerald-300">
              Grün = Überschuss (+)
            </span>
            <span className="rounded-full border border-red-500/40 bg-red-500/15 px-2.5 py-0.5 text-red-300">
              Rot = Zuschuss (-)
            </span>
          </div>
        </div>
        <div className="space-y-3 p-5">
          {monthlySummaries.map((m) => {
            const isPositive = m.ownContributionCents > 0;
            const isNegative = m.ownContributionCents < 0;

            return (
              <div key={m.month} className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                  <span className="font-semibold text-slate-200">{m.month}</span>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-emerald-400">
                      +{eur.format(m.incomeCents / 100)}
                    </span>
                    <span className="text-red-400">
                      -{eur.format(m.totalOutflowCents / 100)}
                    </span>
                    {m.loanPaymentCents > 0 && (
                      <span className="text-amber-300/90">
                        Darlehen: -{eur.format(m.loanPaymentCents / 100)}
                      </span>
                    )}
                    <span
                      className={`rounded-md border px-2 py-0.5 font-semibold ${
                        isNegative
                          ? "border-red-500/45 bg-red-500/15 text-red-300"
                          : isPositive
                            ? "border-emerald-500/45 bg-emerald-500/15 text-emerald-300"
                            : "border-[#242E42] bg-[#171E2E] text-slate-300"
                      }`}
                    >
                      Eigenbeitrag: {formatSignedEur(m.ownContributionCents)}
                    </span>
                  </div>
                </div>
                <div className="grid h-2.5 grid-cols-2 gap-1 overflow-hidden rounded-full bg-[#171E2E]">
                  <div className="flex justify-end bg-[#171E2E]">
                    <div
                      className="h-full rounded-l-full bg-emerald-500"
                      style={{
                        width: `${Math.round((m.incomeCents / maxMonthBar) * 100)}%`,
                      }}
                    />
                  </div>
                  <div className="relative h-full bg-[#171E2E]">
                    <div
                      className="h-full rounded-r-full bg-red-500"
                      style={{
                        width: `${Math.round((m.totalOutflowCents / maxMonthBar) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
          {monthlySummaries.length === 0 && (
            <p className="py-6 text-center text-sm text-slate-400">
              Keine Buchungen für {selectedYear} vorhanden.
            </p>
          )}
        </div>
      </section>

      <section className="overflow-hidden rounded-3xl border border-[#242E42] bg-[#111622]">
        <div className="border-b border-[#242E42] px-5 py-4 text-sm font-semibold text-slate-100">
          Jahresvergleich
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm tabular-nums">
            <thead className="bg-[#171E2E] text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-5 py-3">Jahr</th>
                <th className="px-5 py-3 text-right">Einnahmen</th>
                <th className="px-5 py-3 text-right">Ausgaben</th>
                <th className="px-5 py-3 text-right">Eigenbeitrag</th>
                <th className="px-5 py-3 text-right">Saldo</th>
                <th className="px-5 py-3 text-right">Kostenquote</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1D2536]">
              {yearlySummaries.map((y) => (
                <tr key={y.year} className="hover:bg-[#171E2E]/75">
                  <td className="px-5 py-3 font-semibold text-slate-100">{y.year}</td>
                  <td className="px-5 py-3 text-right font-medium text-emerald-400">
                    {eur.format(y.incomeCents / 100)}
                  </td>
                  <td className="px-5 py-3 text-right font-medium text-red-400">
                    {eur.format(y.totalOutflowCents / 100)}
                  </td>
                  <td
                    className={`px-5 py-3 text-right font-semibold ${
                      y.ownContributionCents < 0
                        ? "text-red-400"
                        : y.ownContributionCents > 0
                          ? "text-emerald-400"
                          : "text-slate-300"
                    }`}
                  >
                    {formatSignedEur(y.ownContributionCents)}
                  </td>
                  <td
                    className={`px-5 py-3 text-right font-semibold ${
                      y.netCents >= 0 ? "text-emerald-400" : "text-red-400"
                    }`}
                  >
                    {formatSignedEur(y.netCents)}
                  </td>
                  <td className="px-5 py-3 text-right text-slate-400">
                    {y.expenseRatioPct.toFixed(1)} %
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