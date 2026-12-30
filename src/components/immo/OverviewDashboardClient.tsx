"use client";

import { useMemo, useState } from "react";
import Link from "next/link";

export interface OverviewEntry {
  id: string;
  booking_date: string;
  doc_ref: string;
  entry_type: "Einnahme" | "Ausgabe";
  category: string;
  unit: string;
  income_eur: number;
  expense_eur: number;
  allocatable: boolean;
  status: "Bezahlt" | "Offen";
  note: string | null;
  has_receipt: boolean;
}

interface GroupedVorgang {
  key: string;
  baseRef: string;
  bookingDate: string;
  unit: string;
  count: number;
  income: number;
  expense: number;
  net: number;
  openCount: number;
  missingReceipts: number;
  categories: string[];
}

const eur = new Intl.NumberFormat("de-DE", {
  style: "currency",
  currency: "EUR",
});

const ACQUISITION_CATEGORIES = new Set([
  "Grundbuchkosten",
  "Notarkosten",
  "Steuern",
]);

function deriveGroupKey(entry: OverviewEntry): { key: string; label: string } {
  const ref = entry.doc_ref.trim().toUpperCase();
  const unit = (entry.unit || "WE 14 Gesamt").trim().toUpperCase();
  const abrMatch = ref.match(/^(ABR-\d{4}-\d{2})/);
  if (abrMatch) {
    return { key: `${abrMatch[1]}::${unit}`, label: abrMatch[1] };
  }
  return { key: `SINGLE::${entry.id}`, label: entry.doc_ref };
}

export function OverviewDashboardClient({ entries }: { entries: OverviewEntry[] }) {
  const [showAllGroups, setShowAllGroups] = useState(false);

  const metrics = useMemo(() => {
    const months = Array.from(
      new Set(entries.map((e) => e.booking_date.slice(0, 7)))
    )
      .sort()
      .reverse();
    const latestMonth = months[0] ?? null;
    const prevMonth = months[1] ?? null;

    const sumMonth = (ym: string | null) => {
      if (!ym) return { income: 0, expense: 0, net: 0 };
      const slice = entries.filter((e) => e.booking_date.startsWith(ym));
      const income = slice.reduce((s, e) => s + e.income_eur, 0);
      const expense = slice.reduce((s, e) => s + e.expense_eur, 0);
      return { income, expense, net: income - expense };
    };

    const currentMonthStats = sumMonth(latestMonth);
    const previousMonthStats = sumMonth(prevMonth);

    const totalIncome = entries.reduce((s, e) => s + e.income_eur, 0);
    const totalExpense = entries.reduce((s, e) => s + e.expense_eur, 0);
    const totalNet = totalIncome - totalExpense;

    const runningExpense = entries
      .filter((e) => e.entry_type === "Ausgabe" && !ACQUISITION_CATEGORIES.has(e.category))
      .reduce((s, e) => s + e.expense_eur, 0);

    const acquisitionExpense = entries
      .filter((e) => e.entry_type === "Ausgabe" && ACQUISITION_CATEGORIES.has(e.category))
      .reduce((s, e) => s + e.expense_eur, 0);

    const allocatableExpense = entries
      .filter((e) => e.entry_type === "Ausgabe" && e.allocatable)
      .reduce((s, e) => s + e.expense_eur, 0);

    const openEntries = entries.filter((e) => e.status === "Offen");
    const openSum = openEntries.reduce((s, e) => s + e.expense_eur, 0);

    const missingReceiptEntries = entries.filter(
      (e) => e.entry_type === "Ausgabe" && e.expense_eur > 0 && !e.has_receipt
    );

    const runningRatio =
      totalIncome > 0 ? Math.round((runningExpense / totalIncome) * 100) : 0;

    // Gruppierte Vorgänge
    const map = new Map<string, GroupedVorgang>();
    for (const e of entries) {
      const { key, label } = deriveGroupKey(e);
      const isMissingReceipt =
        e.entry_type === "Ausgabe" && e.expense_eur > 0 && !e.has_receipt;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          key,
          baseRef: label,
          bookingDate: e.booking_date,
          unit: e.unit,
          count: 1,
          income: e.income_eur,
          expense: e.expense_eur,
          net: e.income_eur - e.expense_eur,
          openCount: e.status === "Offen" ? 1 : 0,
          missingReceipts: isMissingReceipt ? 1 : 0,
          categories: [e.category],
        });
      } else {
        existing.count += 1;
        existing.income += e.income_eur;
        existing.expense += e.expense_eur;
        existing.net += e.income_eur - e.expense_eur;
        if (e.status === "Offen") existing.openCount += 1;
        if (isMissingReceipt) existing.missingReceipts += 1;
        if (!existing.categories.includes(e.category)) existing.categories.push(e.category);
      }
    }

    const groupedVorgaenge = Array.from(map.values()).sort((a, b) =>
      b.bookingDate.localeCompare(a.bookingDate)
    );

    return {
      latestMonth,
      prevMonth,
      currentMonthStats,
      previousMonthStats,
      totalIncome,
      totalExpense,
      totalNet,
      runningExpense,
      acquisitionExpense,
      allocatableExpense,
      openEntries,
      openSum,
      missingReceiptEntries,
      runningRatio,
      groupedVorgaenge,
    };
  }, [entries]);

  const visibleGroups = showAllGroups
    ? metrics.groupedVorgaenge
    : metrics.groupedVorgaenge.slice(0, 5);

  return (
    <div className="space-y-6">
      {/* KPI-Zeile: Fokus auf Monats-Check, Laufende Quote & Action-Items */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#242E42] bg-[#111622] p-4 tabular-nums">
          <div className="text-xs text-slate-400">
            Monats-Saldo ({metrics.latestMonth ?? "–"})
          </div>
          <div
            className={`mt-1 text-xl font-bold ${
              metrics.currentMonthStats.net >= 0 ? "text-emerald-400" : "text-red-400"
            }`}
          >
            {metrics.currentMonthStats.net >= 0 ? "+" : ""}
            {eur.format(metrics.currentMonthStats.net)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Vormonat ({metrics.prevMonth ?? "–"}):{" "}
            {eur.format(metrics.previousMonthStats.net)}
          </div>
        </div>

        <div className="rounded-2xl border border-[#242E42] bg-[#111622] p-4 tabular-nums">
          <div className="text-xs text-slate-400">Laufende Kostenquote</div>
          <div className="mt-1 text-xl font-bold text-amber-300">
            {metrics.runningRatio} %
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {eur.format(metrics.runningExpense)} laufend vs.{" "}
            {eur.format(metrics.totalIncome)} Einnahmen
          </div>
        </div>

        <div className="rounded-2xl border border-[#242E42] bg-[#111622] p-4 tabular-nums">
          <div className="text-xs text-slate-400">Offene Posten</div>
          <div className="mt-1 text-xl font-bold text-slate-100">
            {metrics.openEntries.length} · {eur.format(metrics.openSum)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Umlagefähig gesamt: {eur.format(metrics.allocatableExpense)}
          </div>
        </div>

        <div className="rounded-2xl border border-amber-400/40 bg-[#1A1811] p-4 tabular-nums">
          <div className="text-xs text-amber-300">Ausgaben ohne Beleg</div>
          <div className="mt-1 text-xl font-bold text-amber-200">
            {metrics.missingReceiptEntries.length}
          </div>
          <div className="mt-1 text-xs text-amber-300/80">
            <Link href="/immobilien/buchungen" className="underline underline-offset-2">
              Im Journal nachpflegen
            </Link>
          </div>
        </div>
      </div>

      {/* Kostenstruktur: Laufend vs. Anschaffung/Steuern */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-3xl border border-[#242E42] bg-[#111622] p-5 tabular-nums">
          <h2 className="text-sm font-semibold text-slate-100">
            Kostenblöcke (Gesamtstand)
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Trennt laufenden WG-Betrieb von Einmal- und Anschaffungsnebenkosten.
          </p>

          <div className="mt-4 space-y-3 text-sm">
            <div className="flex items-center justify-between rounded-2xl bg-[#0B0F17] px-4 py-3">
              <div>
                <div className="font-medium text-slate-200">Laufender Betrieb</div>
                <div className="text-xs text-slate-500">
                  Hausgeld, Verwaltung / Buchhaltung, Instandhaltung, Versicherung
                </div>
              </div>
              <div className="font-semibold text-red-400">
                -{eur.format(metrics.runningExpense)}
              </div>
            </div>

            <div className="flex items-center justify-between rounded-2xl bg-[#0B0F17] px-4 py-3">
              <div>
                <div className="font-medium text-slate-200">
                  Anschaffung & Steuern
                </div>
                <div className="text-xs text-slate-500">
                  Grundbuchkosten, Notarkosten, Steuern (nicht umlagefähig)
                </div>
              </div>
              <div className="font-semibold text-amber-300">
                -{eur.format(metrics.acquisitionExpense)}
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-3xl border border-[#242E42] bg-[#111622] p-5 tabular-nums">
          <h2 className="text-sm font-semibold text-slate-100">
            Action-Items
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Nur Einträge mit Handlungsbedarf (offen oder ohne Beleg).
          </p>

          <div className="mt-4 space-y-2 text-xs">
            {metrics.openEntries.length === 0 &&
            metrics.missingReceiptEntries.length === 0 ? (
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/20 px-4 py-3 text-emerald-300">
                Keine offenen Posten und alle Ausgaben haben einen Beleg.
              </div>
            ) : (
              <>
                {metrics.openEntries.slice(0, 3).map((e) => (
                  <div
                    key={`open-${e.id}`}
                    className="flex items-center justify-between rounded-2xl bg-[#0B0F17] px-3.5 py-2.5"
                  >
                    <span className="truncate text-slate-200">
                      <span className="mr-2 rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                        OFFEN
                      </span>
                      {e.doc_ref} · {e.category}
                    </span>
                    <span className="font-semibold text-red-400">
                      -{eur.format(e.expense_eur)}
                    </span>
                  </div>
                ))}
                {metrics.missingReceiptEntries.slice(0, 3).map((e) => (
                  <div
                    key={`rec-${e.id}`}
                    className="flex items-center justify-between rounded-2xl bg-[#0B0F17] px-3.5 py-2.5"
                  >
                    <span className="truncate text-slate-200">
                      <span className="mr-2 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300">
                        KEIN BELEG
                      </span>
                      {e.booking_date} · {e.doc_ref}
                    </span>
                    <span className="font-semibold text-slate-300">
                      -{eur.format(e.expense_eur)}
                    </span>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Gruppierte letzte Vorgänge */}
      <div className="overflow-hidden rounded-3xl border border-[#242E42] bg-[#111622]">
        <div className="flex items-center justify-between border-b border-[#242E42] px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Letzte Vorgänge (gruppiert)
            </h2>
            <p className="text-xs text-slate-400">
              Monatsabrechnungen (`ABR-YYYY-MM`) sind gebündelt statt als Einzelzeilen aufgelistet.
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <button
              type="button"
              onClick={() => setShowAllGroups((v) => !v)}
              className="rounded-lg border border-[#242E42] px-3 py-1.5 font-medium text-slate-200 hover:bg-[#171E2E]"
            >
              {showAllGroups ? "Weniger" : "Alle Gruppen"}
            </button>
            <Link
              href="/immobilien/buchungen"
              className="font-semibold text-amber-300 hover:underline"
            >
              Journal
            </Link>
          </div>
        </div>

        <div className="divide-y divide-[#1D2536] text-sm tabular-nums">
          {visibleGroups.map((g) => (
            <div
              key={g.key}
              className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-amber-200">
                    {g.baseRef}
                  </span>
                  <span className="text-xs text-slate-400">{g.bookingDate}</span>
                  <span className="rounded-full bg-[#171E2E] px-2 py-0.5 text-[11px] text-slate-300">
                    {g.count} {g.count === 1 ? "Position" : "Positionen"}
                  </span>
                  {g.missingReceipts > 0 && (
                    <span className="rounded-full border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 text-[10px] text-amber-300">
                      {g.missingReceipts} ohne Beleg
                    </span>
                  )}
                </div>
                <div className="mt-0.5 truncate text-xs text-slate-500">
                  {g.unit} · {g.categories.join(", ")}
                </div>
              </div>

              <div className="text-right">
                <div
                  className={`font-semibold ${
                    g.net >= 0 ? "text-emerald-400" : "text-red-400"
                  }`}
                >
                  {g.net >= 0 ? "+" : ""}
                  {eur.format(g.net)}
                </div>
                <div className="text-[11px] text-slate-500">
                  +{eur.format(g.income)} / -{eur.format(g.expense)}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}