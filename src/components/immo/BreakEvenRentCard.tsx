"use client";

import { useMemo, useState, useTransition } from "react";

interface Props {
  currentMonthlyIncomeEur: number;
  monthlyLoanRateEur: number;
  monthlyOperatingExpenseEur: number;
  monthlyReserveBufferEur: number;
  annualizedOperatingExpenseEur?: number;
  lastMonthIncomeEur?: number;
  basisMonths?: number;
  retainedByManagementEur?: number;
  hoaAndManagementFeeEur?: number;
  opexIncludesHoaAndFee?: boolean;
  onSaveBuffer?: (value: number) => Promise<void> | void;
}

const eur = new Intl.NumberFormat("de-DE", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
});

const eurExact = new Intl.NumberFormat("de-DE", {
  style: "currency",
  currency: "EUR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function parseBufferInput(raw: string): number {
  const normalized = raw.replace(",", ".").trim();
  if (!normalized) return 0;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return round2(parsed);
}

export function BreakEvenRentCard(props: Props) {
  const normalizedPropBuffer = Math.max(
    0,
    round2(props.monthlyReserveBufferEur)
  );

  return (
    <BreakEvenRentCardInner
      key={normalizedPropBuffer}
      {...props}
      defaultBuffer={normalizedPropBuffer}
    />
  );
}

function BreakEvenRentCardInner({
  currentMonthlyIncomeEur,
  monthlyLoanRateEur,
  monthlyOperatingExpenseEur,
  defaultBuffer,
  annualizedOperatingExpenseEur,
  lastMonthIncomeEur,
  basisMonths,
  retainedByManagementEur = 80,
  hoaAndManagementFeeEur = 264.01,
  opexIncludesHoaAndFee = false,
  onSaveBuffer,
}: Props & { defaultBuffer: number }) {
  const [includeBuffer, setIncludeBuffer] = useState(true);
  const [reserveBufferEur, setReserveBufferEur] = useState(defaultBuffer);
  const [bufferDraft, setBufferDraft] = useState(String(defaultBuffer));
  const [savedBufferEur, setSavedBufferEur] = useState(defaultBuffer);
  const [useAnnualizedOpex, setUseAnnualizedOpex] = useState(false);
  const [includePrePayoutDeductions, setIncludePrePayoutDeductions] =
    useState(true);
  const [extraRateEur, setExtraRateEur] = useState(0);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, startSaveTransition] = useTransition();

  const hasAnnualized =
    typeof annualizedOperatingExpenseEur === "number" &&
    Number.isFinite(annualizedOperatingExpenseEur) &&
    annualizedOperatingExpenseEur > 0;

  const calc = useMemo(() => {
    const rate = round2(
      Math.max(0, monthlyLoanRateEur) + Math.max(0, extraRateEur)
    );
    const rawOpex = Math.max(
      0,
      useAnnualizedOpex && hasAnnualized
        ? annualizedOperatingExpenseEur!
        : monthlyOperatingExpenseEur
    );
    const retained = Math.max(0, retainedByManagementEur);
    const hoaAndFee = Math.max(0, hoaAndManagementFeeEur);
    const prePayoutTotal = round2(retained + hoaAndFee);

    const effectiveOpex =
      includePrePayoutDeductions && opexIncludesHoaAndFee
        ? Math.max(rawOpex, hoaAndFee)
        : rawOpex;

    const buffer = includeBuffer ? Math.max(0, reserveBufferEur) : 0;

    const targetRentEur = round2(
      includePrePayoutDeductions
        ? opexIncludesHoaAndFee
          ? rate + effectiveOpex + buffer + retained
          : rate + effectiveOpex + buffer + prePayoutTotal
        : rate + effectiveOpex + buffer
    );

    const expectedPayoutAtTargetEur = round2(targetRentEur - prePayoutTotal);
    const gapEur = round2(targetRentEur - currentMonthlyIncomeEur);
    const isGreen = gapEur <= 0;

    return {
      rate,
      opex: round2(effectiveOpex),
      retained,
      hoaAndFee,
      prePayoutTotal,
      buffer,
      targetRentEur,
      expectedPayoutAtTargetEur,
      gapEur,
      isGreen,
    };
  }, [
    currentMonthlyIncomeEur,
    monthlyLoanRateEur,
    extraRateEur,
    monthlyOperatingExpenseEur,
    annualizedOperatingExpenseEur,
    hasAnnualized,
    useAnnualizedOpex,
    includeBuffer,
    reserveBufferEur,
    retainedByManagementEur,
    hoaAndManagementFeeEur,
    includePrePayoutDeductions,
    opexIncludesHoaAndFee,
  ]);

  function handleSave(valueToSave = reserveBufferEur) {
    if (!onSaveBuffer) return;
    const clean = Math.max(0, round2(valueToSave));
    setSaveError(null);
    setSaveMessage(null);

    startSaveTransition(async () => {
      try {
        await onSaveBuffer(clean);
        setSavedBufferEur(clean);
        setReserveBufferEur(clean);
        setBufferDraft(String(clean));
        setSaveMessage("Gespeichert");
      } catch (err) {
        setSaveError(
          err instanceof Error ? err.message : "Speichern fehlgeschlagen"
        );
      }
    });
  }

  const isDirty = reserveBufferEur !== savedBufferEur;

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
            {includePrePayoutDeductions && (
              <span className="ml-2 text-slate-300">
                (Auszahlung am Ziel:{" "}
                {eurExact.format(calc.expectedPayoutAtTargetEur)})
              </span>
            )}
            {typeof lastMonthIncomeEur === "number" &&
              Number.isFinite(lastMonthIncomeEur) && (
                <span className="ml-2 text-slate-500">
                  (Letzter Monat: {eur.format(lastMonthIncomeEur)})
                </span>
              )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label
            title={`Einbehalte: ${eurExact.format(calc.retained)} + WEG/Verwaltung: ${eurExact.format(calc.hoaAndFee)}`}
            className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#2D3952] bg-[#171E2E] px-3 py-2 text-xs text-slate-200"
          >
            <input
              type="checkbox"
              checked={includePrePayoutDeductions}
              onChange={(e) => setIncludePrePayoutDeductions(e.target.checked)}
              className="accent-violet-400"
            />
            Vorab-Abzüge ({eurExact.format(calc.prePayoutTotal)})
          </label>
          {hasAnnualized && (
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#2D3952] bg-[#171E2E] px-3 py-2 text-xs text-slate-200">
              <input
                type="checkbox"
                checked={useAnnualizedOpex}
                onChange={(e) => setUseAnnualizedOpex(e.target.checked)}
                className="accent-amber-400"
              />
              12M-Schnitt Kosten
            </label>
          )}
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
      </div>

      <div className="mt-4 grid gap-3 text-xs tabular-nums sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-2xl border border-[#1E273B] bg-[#0B0F17] p-3">
          <div className="text-slate-400">Kapitaldienst (Rate)</div>
          <div className="mt-1 text-sm font-semibold text-slate-100">
            {eur.format(calc.rate)}
          </div>
        </div>

        <div className="rounded-2xl border border-[#1E273B] bg-[#0B0F17] p-3">
          <div className="text-slate-400">
            Laufende Kosten
            {typeof basisMonths === "number" && basisMonths > 0
              ? ` (${useAnnualizedOpex && hasAnnualized ? "12M" : `${basisMonths}M`})`
              : ""}
          </div>
          <div className="mt-1 text-sm font-semibold text-slate-100">
            {eur.format(calc.opex)}
          </div>
        </div>

        <div className="rounded-2xl border border-[#1E273B] bg-[#0B0F17] p-3">
          <div className="text-slate-400">Einbehalt + WEG/Verw.</div>
          <div className="mt-1 text-sm font-semibold text-violet-200">
            {includePrePayoutDeductions
              ? eurExact.format(calc.prePayoutTotal)
              : "0,00 €"}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {eurExact.format(calc.retained)} + {eurExact.format(calc.hoaAndFee)}
          </div>
        </div>

        <div className="rounded-2xl border border-[#1E273B] bg-[#0B0F17] p-3">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="reserve-buffer" className="text-slate-400">
              Puffer / Rücklage (€/M)
            </label>
            <div className="flex items-center gap-2">
              {reserveBufferEur !== defaultBuffer && (
                <button
                  type="button"
                  onClick={() => {
                    setReserveBufferEur(defaultBuffer);
                    setBufferDraft(String(defaultBuffer));
                  }}
                  className="text-[11px] text-slate-400 hover:text-slate-200 hover:underline"
                >
                  Reset
                </button>
              )}
              {onSaveBuffer && (
                <button
                  type="button"
                  disabled={isSaving || !isDirty}
                  onClick={() => handleSave(reserveBufferEur)}
                  className="text-[11px] font-medium text-amber-300 hover:underline disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {isSaving ? "Speichert…" : "Speichern"}
                </button>
              )}
            </div>
          </div>
          <input
            id="reserve-buffer"
            type="number"
            min={0}
            step={25}
            disabled={!includeBuffer || isSaving}
            value={bufferDraft}
            onChange={(e) => {
              const raw = e.target.value;
              setBufferDraft(raw);
              setReserveBufferEur(parseBufferInput(raw));
              setSaveMessage(null);
              setSaveError(null);
            }}
            onBlur={() => {
              const clean = parseBufferInput(bufferDraft);
              setReserveBufferEur(clean);
              setBufferDraft(String(clean));
            }}
            className="mt-1 w-full rounded-lg border border-[#2D3952] bg-[#111622] px-2 py-1 text-sm font-semibold text-amber-300 disabled:opacity-50"
          />
          {saveError && (
            <div className="mt-1 text-[11px] text-rose-400">{saveError}</div>
          )}
          {!saveError && saveMessage && (
            <div className="mt-1 text-[11px] text-emerald-400">{saveMessage}</div>
          )}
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
            onChange={(e) =>
              setExtraRateEur(Math.max(0, Number(e.target.value) || 0))
            }
            className="mt-1 w-full rounded-lg border border-[#2D3952] bg-[#111622] px-2 py-1 text-sm font-semibold text-slate-100"
          />
        </div>
      </div>
    </section>
  );
}