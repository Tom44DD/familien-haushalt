import { redirect } from "next/navigation";
import { getVerifiedImmoSession } from "@/lib/immoAuth";
import { getSupabaseServer } from "@/lib/supabase";
import { getOwnerLoanSchedules } from "@/lib/immoLoanSchedules";
import { AuswertungExportBar } from "@/components/immo/AuswertungExportBar";
import { BreakEvenRentCard } from "@/components/immo/BreakEvenRentCard";
import { ImmoComparisonClient } from "@/components/immo/ImmoComparisonClient";
import { LoanScheduleManager } from "@/components/immo/LoanScheduleManager";
import type { ImmoJournalRow } from "@/lib/immoExport";

export const dynamic = "force-dynamic";

interface DbRow {
  id: string;
  booking_date: string;
  doc_ref: string | null;
  entry_type: "Einnahme" | "Ausgabe";
  category: string;
  allocatable: boolean | null;
  status: "Bezahlt" | "Offen";
  income_eur: number | string | null;
  expense_eur: number | string | null;
  note: string | null;
  receipt_name: string | null;
  receipt_path: string | null;
  receipt_required: boolean | null;
}

const eur = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });

const NON_OPERATING_TAGS = [
  "[ek]",
  "[ank]",
  "[capex]",
  "[einmalig]",
  "[kapital]",
  "[storno]",
  "[grunderwerbsteuer]",
] as const;

const NON_OPERATING_CATEGORIES = new Set([
  "grundbuchkosten",
  "grunderwerbsteuer",
  "notarkosten",
  "eigenkapital",
  "einlage",
]);

function toNum(v: number | string | null | undefined): number {
  if (v === null || v === undefined) return 0;
  if (typeof v === "string" && v.trim() === "") return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function toCents(amount: number): number {
  return Math.round(amount * 100);
}

function isBufferEntry(row: DbRow): boolean {
  const note = (row.note ?? "").toLowerCase();
  const category = (row.category ?? "").toLowerCase();
  return (
    note.includes("[puffer]") ||
    note.includes("puffer für kleinstausgaben") ||
    category.includes("puffer")
  );
}

function isNonOperatingEntry(row: DbRow): boolean {
  if (isBufferEntry(row)) return true;

  const note = (row.note ?? "").toLowerCase();
  const category = (row.category ?? "").trim().toLowerCase();

  if (NON_OPERATING_CATEGORIES.has(category)) return true;
  if (note.includes("grunderwerbsteuer")) return true;

  return NON_OPERATING_TAGS.some((tag) => note.includes(tag));
}

function getLoanMonthlyRateEur(schedule: unknown): number {
  if (!schedule || typeof schedule !== "object") return 0;
  const rec = schedule as Record<string, unknown>;
  if (
    typeof rec.monthlyPaymentCents === "number" &&
    Number.isFinite(rec.monthlyPaymentCents)
  ) {
    return rec.monthlyPaymentCents / 100;
  }
  const raw =
    rec.monthlyPaymentEur ??
    rec.monthly_payment_eur ??
    rec.monthlyRateEur ??
    rec.monthly_rate_eur ??
    rec.annuityEur ??
    0;
  return toNum(raw as number | string | null | undefined);
}

export default async function AuswertungPage() {
  const session = await getVerifiedImmoSession();
  if (!session) {
    redirect("/immobilien/login");
  }

  const supabase = getSupabaseServer();

  const [{ data, error }, loanSchedules] = await Promise.all([
    supabase
      .schema("immo")
      .from("journal_entries")
      .select(
        "id, booking_date, doc_ref, entry_type, category, allocatable, status, income_eur, expense_eur, note, receipt_name, receipt_path, receipt_required"
      )
      .eq("owner_user_id", session.userId)
      .order("booking_date", { ascending: false }),
    getOwnerLoanSchedules(session.userId),
  ]);

  if (error) throw new Error(error.message);

  const rows = (data ?? []) as DbRow[];
  const bufferRows = rows.filter(isBufferEntry);
  const nonOperatingRows = rows.filter(isNonOperatingEntry);
  const operatingRows = rows.filter((r) => !isNonOperatingEntry(r));

  const bufferExpenseEur = bufferRows.reduce(
    (sum, r) => sum + toNum(r.expense_eur),
    0
  );
  const nonOperatingExpenseEur = nonOperatingRows.reduce(
    (sum, r) => sum + toNum(r.expense_eur),
    0
  );
  const nonOperatingIncomeEur = nonOperatingRows.reduce(
    (sum, r) => sum + toNum(r.income_eur),
    0
  );

  const activeLoanRateEur = loanSchedules
    .filter((l) => Boolean(l.isActive))
    .reduce((sum, l) => sum + getLoanMonthlyRateEur(l), 0);

  const operatingIncomeSum = operatingRows.reduce(
    (sum, r) => sum + toNum(r.income_eur),
    0
  );
  const operatingExpenseSum = operatingRows.reduce(
    (sum, r) => sum + toNum(r.expense_eur),
    0
  );

  const operatingMonths = [
    ...new Set(operatingRows.map((r) => r.booking_date?.slice(0, 7)).filter(Boolean)),
  ].sort();
  const monthsCount = Math.max(1, operatingMonths.length);
  const latestMonth = operatingMonths[operatingMonths.length - 1];

  const currentMonthlyIncomeEur = operatingIncomeSum / monthsCount;
  const monthlyOperatingExpenseEur = operatingExpenseSum / monthsCount;
  const annualizedOperatingExpenseEur = operatingExpenseSum / Math.max(12, monthsCount);
  const monthlyReserveBufferEur = bufferExpenseEur / monthsCount;

  const lastMonthIncomeEur = latestMonth
    ? operatingRows
        .filter((r) => r.booking_date?.startsWith(latestMonth))
        .reduce((sum, r) => sum + toNum(r.income_eur), 0)
    : undefined;

  const byCategory = new Map<
    string,
    {
      label: string;
      income: number;
      expense: number;
      allocatableExpense: number;
      isExcluded: boolean;
      isBuffer: boolean;
    }
  >();

  for (const r of rows) {
    const buffer = isBufferEntry(r);
    const excluded = isNonOperatingEntry(r);
    const mapKey = `${buffer ? "buf:" : excluded ? "cap:" : "op:"}${r.category}`;
    const label = buffer
      ? `${r.category} (Puffer/Rücklage)`
      : excluded
        ? `${r.category} (Anschaffung/Kapital)`
        : r.category;
    const cur = byCategory.get(mapKey) ?? {
      label,
      income: 0,
      expense: 0,
      allocatableExpense: 0,
      isExcluded: excluded,
      isBuffer: buffer,
    };
    const inc = toNum(r.income_eur);
    const exp = toNum(r.expense_eur);
    cur.income += inc;
    cur.expense += exp;
    if (r.allocatable) cur.allocatableExpense += exp;
    byCategory.set(mapKey, cur);
  }

  const entries = [...byCategory.entries()].sort(
    (a, b) => b[1].income + b[1].expense - (a[1].income + a[1].expense)
  );
  const maxVolume = Math.max(
    1,
    ...entries.map(([, v]) => Math.max(v.income, v.expense))
  );

  const comparisonRows: ImmoJournalRow[] = rows.map((r) => {
    const isIncome = r.entry_type === "Einnahme";
    const amountCents = isIncome
      ? toCents(toNum(r.income_eur))
      : toCents(toNum(r.expense_eur));
    const receiptRequired = Boolean(r.receipt_required);
    const hasReceipt = Boolean(r.receipt_path || r.receipt_name);

    return {
      id: r.id,
      entry_date: r.booking_date,
      reference: r.doc_ref,
      category: r.category,
      entry_type: isIncome ? "income" : "expense",
      allocatable: Boolean(r.allocatable),
      status: r.status === "Bezahlt" ? "paid" : "open",
      amount_cents: amountCents,
      notes: r.note,
      receipt_name: r.receipt_name,
      receipt_required: receiptRequired,
      receipt_missing: receiptRequired && !hasReceipt,
    };
  });

  return (
    <section className="min-h-screen space-y-8 rounded-3xl border border-[#242E42] bg-[#0B0F17] p-6 text-slate-100">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="inline-flex rounded-full border border-amber-400/40 bg-amber-400/15 px-3 py-1 text-xs font-semibold text-amber-300">
            Warthaer Str. 14 · WE 14
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-100">
            Auswertung & Eigenbeitrag
          </h1>
          <p className="text-sm text-slate-400">
            Monatlicher Zuschussbedarf, Jahresvergleich, Darlehensplan, Nebenkostenbasis und Export.
          </p>
        </div>
      </div>

      {nonOperatingRows.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-xs text-amber-200 tabular-nums">
          <span>
            Nicht-operative Buchungen ({nonOperatingRows.length}, inkl. Puffer:{" "}
            {bufferRows.length}) sind aus dem laufenden Eigenbeitrag ausgeklammert,
            bleiben aber in der Kategorieübersicht und im Export sichtbar.
          </span>
          <span className="font-semibold">
            Ausgeklammert: +{eur.format(nonOperatingIncomeEur)} / -
            {eur.format(nonOperatingExpenseEur)} (Puffer:{" "}
            {eur.format(bufferExpenseEur)})
          </span>
        </div>
      )}

      <BreakEvenRentCard
        currentMonthlyIncomeEur={currentMonthlyIncomeEur}
        monthlyLoanRateEur={activeLoanRateEur}
        monthlyOperatingExpenseEur={monthlyOperatingExpenseEur}
        monthlyReserveBufferEur={monthlyReserveBufferEur}
        annualizedOperatingExpenseEur={annualizedOperatingExpenseEur}
        lastMonthIncomeEur={lastMonthIncomeEur}
        basisMonths={monthsCount}
      />

      <AuswertungExportBar
        rows={comparisonRows}
        propertyLabel="warthaer-str-14-we14"
      />

      <ImmoComparisonClient rows={comparisonRows} loanSchedules={loanSchedules} />

      <LoanScheduleManager initialSchedules={loanSchedules} />

      <div className="space-y-3">
        <h2 className="text-lg font-semibold tracking-tight text-slate-100">
          Nach Kategorie
        </h2>

        {entries.map(([key, v]) => (
          <div
            key={key}
            className={`space-y-3 rounded-3xl border p-5 ${
              v.isExcluded
                ? "border-amber-400/35 bg-[#161518]"
                : "border-[#242E42] bg-[#111622]"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-100">{v.label}</span>
                {v.isExcluded && (
                  <span className="rounded-md border border-amber-400/40 bg-amber-400/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                    {v.isBuffer
                      ? "Rücklage / nicht im Eigenbeitrag"
                      : "Anschaffung/Kapital / nicht im Eigenbeitrag"}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-4 tabular-nums">
                <span className="font-medium text-emerald-400">
                  +{eur.format(v.income)}
                </span>
                <span className="font-medium text-red-400">
                  -{eur.format(v.expense)}
                </span>
                <span className="text-slate-300">
                  Saldo: {eur.format(v.income - v.expense)}
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="h-2 overflow-hidden rounded-full bg-[#171E2E]">
                <div
                  className="h-full bg-emerald-500"
                  style={{ width: `${Math.round((v.income / maxVolume) * 100)}%` }}
                />
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-[#171E2E]">
                <div
                  className="h-full bg-red-500"
                  style={{ width: `${Math.round((v.expense / maxVolume) * 100)}%` }}
                />
              </div>
            </div>

            {v.allocatableExpense > 0 && (
              <div className="text-xs font-medium text-amber-300 tabular-nums">
                Davon umlagefähig: {eur.format(v.allocatableExpense)}
              </div>
            )}
          </div>
        ))}
        {entries.length === 0 && (
          <div className="rounded-3xl border border-[#242E42] bg-[#111622] p-8 text-center text-sm text-slate-400">
            Noch keine Daten für die Auswertung vorhanden.
          </div>
        )}
      </div>
    </section>
  );
}