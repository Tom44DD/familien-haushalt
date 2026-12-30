"use client";

import { useMemo } from "react";

export interface YearlyRow {
  year: number;
  interestYearEur: number;
  principalYearEur: number;
  remainingDebtEur: number;
  isPostFixedRate: boolean;
  estimatedValueEur: number | null;
  netWorthEur: number | null;
  cumulativeCashflowEur: number | null;
}

export interface ProjectionParams {
  simYears: number;
  simInterestPct: number;
  simFollowUpInterestPct: number;
  simAppreciationPct: number;
  vacancyPct: number;
  annualSpecialRepaymentEur: number;
  marginalTaxRatePct: number;
  reservePerSqmMonthEur: number;
}

interface Props extends ProjectionParams {
  yearlyRows: YearlyRow[];
  onChangeParams: (next: Partial<ProjectionParams>) => void;
}

const eur = new Intl.NumberFormat("de-DE", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
});

const eurAxis = new Intl.NumberFormat("de-DE", {
  notation: "compact",
  compactDisplay: "short",
  maximumFractionDigits: 0,
});

export function WealthProjectionSection({
  yearlyRows,
  simYears,
  simInterestPct,
  simFollowUpInterestPct,
  simAppreciationPct,
  vacancyPct,
  annualSpecialRepaymentEur,
  marginalTaxRatePct,
  reservePerSqmMonthEur,
  onChangeParams,
}: Props) {
  const chartGeometry = useMemo(() => {
    if (yearlyRows.length === 0) return null;
    const width = 820;
    const height = 230;
    const padLeft = 64;
    const padRight = 18;
    const padTop = 16;
    const padBottom = 34;

    const rawMax = Math.max(
      1,
      ...yearlyRows.map((r) => Math.max(r.remainingDebtEur, r.estimatedValueEur ?? 0))
    );
    const step = rawMax <= 100_000 ? 25_000 : 50_000;
    const maxVal = Math.ceil(rawMax / step) * step;

    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const toX = (idx: number) =>
      padLeft + (idx / Math.max(1, yearlyRows.length - 1)) * plotW;
    const toY = (val: number) =>
      padTop + plotH - (Math.max(0, val) / maxVal) * plotH;

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => ({
      value: maxVal * t,
      y: toY(maxVal * t),
    }));

    const tickStep = Math.max(1, Math.ceil(yearlyRows.length / 7));
    const xTicks = yearlyRows
      .map((r, i) => ({ row: r, i }))
      .filter(
        ({ i, row }) =>
          i === 0 || i === yearlyRows.length - 1 || row.year % tickStep === 0
      );

    const debtPath = yearlyRows
      .map(
        (r, i) =>
          `${i === 0 ? "M" : "L"} ${toX(i).toFixed(1)} ${toY(r.remainingDebtEur).toFixed(1)}`
      )
      .join(" ");

    const hasVal = yearlyRows.some((r) => r.estimatedValueEur !== null);
    const valuePath = hasVal
      ? yearlyRows
          .map(
            (r, i) =>
              `${i === 0 ? "M" : "L"} ${toX(i).toFixed(1)} ${toY(r.estimatedValueEur ?? 0).toFixed(1)}`
          )
          .join(" ")
      : null;

    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      plotH,
      debtPath,
      valuePath,
      yTicks,
      xTicks,
      toX,
    };
  }, [yearlyRows]);

  return (
    <section className="space-y-4 rounded-3xl border border-[#242E42] bg-[#111622] p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-base font-semibold text-slate-100">
          Langfrist-Projektion (Tilgung, Zinsbindung &amp; Vermögen)
        </h2>
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
          <label className="flex items-center gap-2">
            <span>Horizont: {simYears} J.</span>
            <input
              type="range"
              min={5}
              max={35}
              value={simYears}
              onChange={(e) => onChangeParams({ simYears: Number(e.target.value) })}
            />
          </label>
          <label className="flex items-center gap-2">
            <span>Zins: {simInterestPct.toFixed(1)} %</span>
            <input
              type="range"
              min={0.5}
              max={8}
              step={0.1}
              value={simInterestPct}
              onChange={(e) => onChangeParams({ simInterestPct: Number(e.target.value) })}
            />
          </label>
          <label className="flex items-center gap-2">
            <span>Anschlusszins: {simFollowUpInterestPct.toFixed(1)} %</span>
            <input
              type="range"
              min={0.5}
              max={8}
              step={0.1}
              value={simFollowUpInterestPct}
              onChange={(e) =>
                onChangeParams({ simFollowUpInterestPct: Number(e.target.value) })
              }
            />
          </label>
          <label className="flex items-center gap-2">
            <span>Wertentwicklung: {simAppreciationPct.toFixed(1)} %</span>
            <input
              type="range"
              min={-2}
              max={5}
              step={0.1}
              value={simAppreciationPct}
              onChange={(e) => onChangeParams({ simAppreciationPct: Number(e.target.value) })}
            />
          </label>
          <label className="flex items-center gap-2">
            <span>Leerstand: {vacancyPct} %</span>
            <input
              type="range"
              min={0}
              max={25}
              step={1}
              value={vacancyPct}
              onChange={(e) => onChangeParams({ vacancyPct: Number(e.target.value) })}
            />
          </label>
          <label className="flex items-center gap-2">
            <span>Sondertilgung/J.: {eur.format(annualSpecialRepaymentEur)}</span>
            <input
              type="range"
              min={0}
              max={15000}
              step={500}
              value={annualSpecialRepaymentEur}
              onChange={(e) =>
                onChangeParams({ annualSpecialRepaymentEur: Number(e.target.value) })
              }
            />
          </label>
          <label className="flex items-center gap-2">
            <span>Grenzsteuersatz: {marginalTaxRatePct} %</span>
            <input
              type="range"
              min={0}
              max={45}
              step={1}
              value={marginalTaxRatePct}
              onChange={(e) => onChangeParams({ marginalTaxRatePct: Number(e.target.value) })}
            />
          </label>
          <label className="flex items-center gap-2">
            <span>Rücklage/M: {eur.format(reservePerSqmMonthEur)}</span>
            <input
              type="range"
              min={0}
              max={500}
              step={25}
              value={reservePerSqmMonthEur}
              onChange={(e) => onChangeParams({ reservePerSqmMonthEur: Number(e.target.value) })}
            />
          </label>
        </div>
      </div>

      {chartGeometry && (
        <div className="rounded-2xl border border-[#242E42] bg-[#0B0F17] p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-400">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-amber-400" />
                Restschuld
              </span>
              {chartGeometry.valuePath && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  Objektwert
                </span>
              )}
            </div>
            <span>Achsen: EUR (Y) · Jahre (X)</span>
          </div>
          <svg
            viewBox={`0 0 ${chartGeometry.width} ${chartGeometry.height}`}
            className="h-56 w-full"
            role="img"
            aria-label="Verlauf von Restschuld und Objektwert mit Achsenbeschriftung"
          >
            {chartGeometry.yTicks.map((tick) => (
              <g key={tick.value}>
                <line
                  x1={chartGeometry.padLeft}
                  y1={tick.y}
                  x2={chartGeometry.width - chartGeometry.padRight}
                  y2={tick.y}
                  stroke="#1D2536"
                  strokeDasharray="3 3"
                />
                <text
                  x={chartGeometry.padLeft - 8}
                  y={tick.y + 3.5}
                  textAnchor="end"
                  fill="#94a3b8"
                  fontSize="10"
                >
                  {eurAxis.format(tick.value)} €
                </text>
              </g>
            ))}

            <line
              x1={chartGeometry.padLeft}
              y1={chartGeometry.padTop + chartGeometry.plotH}
              x2={chartGeometry.width - chartGeometry.padRight}
              y2={chartGeometry.padTop + chartGeometry.plotH}
              stroke="#334155"
            />

            {chartGeometry.xTicks.map(({ row, i }) => {
              const x = chartGeometry.toX(i);
              const yBase = chartGeometry.padTop + chartGeometry.plotH;
              return (
                <g key={row.year}>
                  <line x1={x} y1={yBase} x2={x} y2={yBase + 4} stroke="#475569" />
                  <text x={x} y={yBase + 16} textAnchor="middle" fill="#94a3b8" fontSize="10">
                    J{row.year}
                  </text>
                </g>
              );
            })}

            <path d={chartGeometry.debtPath} fill="none" stroke="#fbbf24" strokeWidth="2.5" />
            {chartGeometry.valuePath && (
              <path
                d={chartGeometry.valuePath}
                fill="none"
                stroke="#34d399"
                strokeWidth="2.5"
              />
            )}
          </svg>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs tabular-nums">
          <thead className="border-b border-[#242E42] text-slate-400">
            <tr>
              <th className="py-2 pr-4">Jahr</th>
              <th className="py-2 pr-4">Zins / J.</th>
              <th className="py-2 pr-4">Tilgung / J.</th>
              <th className="py-2 pr-4">Restschuld</th>
              <th className="py-2 pr-4">Objektwert</th>
              <th className="py-2 pr-4">Nettovermögen</th>
              <th className="py-2">Kum. Cashflow (Nachsteuer/Rücklage)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1D2536] text-slate-200">
            {yearlyRows.map((row) => (
              <tr key={row.year} className={row.isPostFixedRate ? "bg-amber-400/5" : undefined}>
                <td className="py-2 pr-4">
                  J{row.year}
                  {row.isPostFixedRate && (
                    <span className="ml-1.5 rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                      Anschluss
                    </span>
                  )}
                </td>
                <td className="py-2 pr-4 text-slate-400">{eur.format(row.interestYearEur)}</td>
                <td className="py-2 pr-4 text-emerald-300">
                  {eur.format(row.principalYearEur)}
                </td>
                <td className="py-2 pr-4">{eur.format(row.remainingDebtEur)}</td>
                <td className="py-2 pr-4">
                  {row.estimatedValueEur !== null ? eur.format(row.estimatedValueEur) : "—"}
                </td>
                <td className="py-2 pr-4">
                  {row.netWorthEur !== null ? eur.format(row.netWorthEur) : "—"}
                </td>
                <td className="py-2">
                  {row.cumulativeCashflowEur !== null
                    ? eur.format(row.cumulativeCashflowEur)
                    : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}