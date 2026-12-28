"use client";

import { useMemo, useState } from "react";
import { groupByMonth, groupByYear } from "@/lib/immoAnalytics";
import type { ImmoJournalRow } from "@/lib/immoExport";

const eur = new Intl.NumberFormat("de-DE", {
  style: "currency",
  currency: "EUR",
});

export function ImmoComparisonClient({ rows }: { rows: ImmoJournalRow[] }) {
  const years = useMemo(() => {
    const set = new Set(rows.map((r) => r.entry_date.slice(0, 4)));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [rows]);

  const [selectedYear, setSelectedYear] = useState<string>(years[0] ?? "2026");

  const yearlySummaries = useMemo(() => groupByYear(rows), [rows]);
  const monthlySummaries = useMemo(
    () => groupByMonth(rows, selectedYear),
    [rows, selectedYear]
  );

  const exportUrl = (format: "csv" | "datev") => {
    const params = new URLSearchParams({ format });
    if (selectedYear) params.set("year", selectedYear);
    return `/api/immo/journal/export?${params.toString()}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <label htmlFor="immo-year" className="text-xs text-slate-400">
            Jahr:
          </label>
          <select
            id="immo-year"
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-slate-100"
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
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-800"
          >
            CSV Export
          </a>
          <a
            href={exportUrl("datev")}
            className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/25"
          >
            DATEV-CSV Export
          </a>
        </div>
      </div>

      <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60">
        <div className="border-b border-slate-800 px-5 py-3.5 text-sm font-semibold">
          Jahresvergleich
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
              <tr>
                <th className="px-5 py-3">Jahr</th>
                <th className="px-5 py-3 text-right">Einnahmen</th>
                <th className="px-5 py-3 text-right">Ausgaben</th>
                <th className="px-5 py-3 text-right">Umlagefähig</th>
                <th className="px-5 py-3 text-right">Saldo</th>
                <th className="px-5 py-3 text-right">Kostenquote</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {yearlySummaries.map((y) => (
                <tr key={y.year}>
                  <td className="px-5 py-3 font-medium">{y.year}</td>
                  <td className="px-5 py-3 text-right text-emerald-400">
                    {eur.format(y.incomeCents / 100)}
                  </td>
                  <td className="px-5 py-3 text-right text-rose-400">
                    {eur.format(y.expenseCents / 100)}
                  </td>
                  <td className="px-5 py-3 text-right text-slate-300">
                    {eur.format(y.allocatableExpenseCents / 100)}
                  </td>
                  <td
                    className={`px-5 py-3 text-right font-medium ${
                      y.netCents >= 0 ? "text-emerald-300" : "text-amber-300"
                    }`}
                  >
                    {eur.format(y.netCents / 100)}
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

      <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60">
        <div className="border-b border-slate-800 px-5 py-3.5 text-sm font-semibold">
          Monatsverlauf {selectedYear}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
              <tr>
                <th className="px-5 py-3">Monat</th>
                <th className="px-5 py-3 text-right">Einnahmen</th>
                <th className="px-5 py-3 text-right">Ausgaben</th>
                <th className="px-5 py-3 text-right">Offen</th>
                <th className="px-5 py-3 text-right">Saldo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {monthlySummaries.map((m) => (
                <tr key={m.month}>
                  <td className="px-5 py-3 font-medium">{m.month}</td>
                  <td className="px-5 py-3 text-right text-emerald-400">
                    {eur.format(m.incomeCents / 100)}
                  </td>
                  <td className="px-5 py-3 text-right text-rose-400">
                    {eur.format(m.expenseCents / 100)}
                  </td>
                  <td className="px-5 py-3 text-right text-amber-300">
                    {eur.format(m.openCents / 100)}
                  </td>
                  <td
                    className={`px-5 py-3 text-right font-medium ${
                      m.netCents >= 0 ? "text-emerald-300" : "text-amber-300"
                    }`}
                  >
                    {eur.format(m.netCents / 100)}
                  </td>
                </tr>
              ))}
              {monthlySummaries.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-slate-400">
                    Keine Buchungen für {selectedYear} vorhanden.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}