"use client";

import { useMemo, useState } from "react";

interface Props {
  currentMonthlyIncomeEur: number;
  monthlyLoanRateEur: number;
  monthlyOperatingExpenseEur: number;
  monthlyReserveBufferEur: number;
}

const eur = new Intl.NumberFormat("de-DE", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
});

export function BreakEvenRentCard({
  currentMonthlyIncomeEur,
  monthlyLoanRateEur,
  monthlyOperatingExpenseEur,
  monthlyReserveBufferEur,
}: Props) {
  const [includeBuffer, setIncludeBuffer] = useState(true);
  const [extraRateEur, setExtraRateEur] = useState(0);

  const calc = useMemo(() => {
    const rate = Math.max(0, monthlyLoanRateEur) + Math.max(0, extraRateEur);
    const opex = Math.max(0, monthlyOperatingExpenseEur);
    const buffer = includeBuffer ? Math.max(0, monthlyReserveBufferEur) : 0;

    const targetRentEur = rate + opex + buffer;
    const gapEur = targetRentEur - currentMonthlyIncomeEur;
    const isGreen = gapEur <= 0;

    return {
      rate,
      opex,
      buffer,
      targetRentEur,
      gapEur,
      isGreen,
    };
  }, [
    currentMonthlyIncomeEur,
    monthlyLoanRateEur,
    extraRateEur,
    monthlyOperatingExpenseEur,
    includeBuffer,
    monthlyReserveBufferEur,
  ]);

  return (
    <section className="rounded-3xl border border-[#242E42] bg-[#111622] p-5 text-slate-100">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-wider text-slate-400">
            Break-even-Miete / Monat
          </p>
          <h2 className="mt-1 text-lg font-semibold tabular-nums">
            Ziel-Einnahmen: {eur.format(calc.targetRentEur)} / Monat
          </h2>
          <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
            Aktuell: {eur.format(currentMonthlyIncomeEur)}/Monat ·{" "}
            {calc.isGreen ? (
              <span className="font-semibold text-emerald-400">
                Grün (+{eur.format(Math.abs(calc.gapEur))} Puffer)
              </span>
            ) : (
              <span className="font-semibold text-amber-300">
                Fehlbetrag: -{eur.format(calc.gapEur)} / Monat
              </span>
            )}
          </p>
        </div>

        <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#2D3952] bg-[#171E2E] px-3 py-2 text-xs text-slate-200">
          <input
            type="checkbox"
            checked={includeBuffer}
            onChange={(e) => setIncludeBuffer(e.target.checked)}
            className="accent-amber-400"
          />
          Puffer/Rücklage einrechnen
        </label>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-4 text-xs tabular-nums">
        <div className="rounded-2xl border border-[#1E273B] bg-[#0B0F17] p-3">
          <div className="text-slate-400">Kapitaldienst (Rate)</div>
          <div className="mt-1 text-sm font-semibold text-slate-100">
            {eur.format(calc.rate)}
          </div>
        </div>
        <div className="rounded-2xl border border-[#1E273B] bg-[#0B0F17] p-3">
          <div className="text-slate-400">Laufende Kosten</div>
          <div className="mt-1 text-sm font-semibold text-slate-100">
            {eur.format(calc.opex)}
          </div>
        </div>
        <div className="rounded-2xl border border-[#1E273B] bg-[#0B0F17] p-3">
          <div className="text-slate-400">Puffer / Rücklage</div>
          <div className="mt-1 text-sm font-semibold text-amber-300">
            {eur.format(calc.buffer)}
          </div>
        </div>
        <div className="rounded-2xl border border-[#1E273B] bg-[#0B0F17] p-3">
          <label htmlFor="extra-rate" className="block text-slate-400">
            Anschlusszins-Puffer (€/M)
          </label>
          <input
            id="extra-rate"
            type="number"
            min={0}
            step={25}
            value={extraRateEur}
            onChange={(e) => setExtraRateEur(Math.max(0, Number(e.target.value) || 0))}
            className="mt-1 w-full rounded-lg border border-[#2D3952] bg-[#111622] px-2 py-1 text-sm font-semibold text-slate-100"
          />
        </div>
      </div>
    </section>
  );
}