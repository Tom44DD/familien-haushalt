import { getVerifiedImmoSession } from "@/lib/immoAuth";
import { getSupabaseServer } from "@/lib/supabase";
import { calculateAmortizedDebtAsOf } from "@/lib/immoEconomics";
import {
  EconomicsClient,
  type EconomicsViewRow,
  type LoanRecord,
  type PropertyRecord,
} from "@/components/immo/EconomicsClient";

export const dynamic = "force-dynamic";

function toNum(v: unknown): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function inferOperatingMonths(
  row: EconomicsViewRow | null,
  purchaseDate: string | null | undefined,
  asOfDate: Date
): number {
  if (
    row &&
    typeof row.operating_months === "number" &&
    Number.isFinite(row.operating_months) &&
    row.operating_months > 0
  ) {
    return row.operating_months;
  }
  if (!purchaseDate) return 5;
  const start = new Date(purchaseDate);
  if (Number.isNaN(start.getTime())) return 5;
  const diff =
    (asOfDate.getUTCFullYear() - start.getUTCFullYear()) * 12 +
    (asOfDate.getUTCMonth() - start.getUTCMonth()) +
    1;
  return Math.max(1, diff);
}

function normalizeEconomicsViewRow(
  row: EconomicsViewRow | null,
  loans: LoanRecord[],
  purchaseDate: string | null | undefined,
  asOfDate: Date
): EconomicsViewRow | null {
  if (!row) return null;

  const activeLoanRateEur = loans
    .filter((l) => l.is_active)
    .reduce((sum, l) => sum + toNum(l.monthly_payment_eur), 0);

  const operatingMonths = inferOperatingMonths(row, purchaseDate, asOfDate);
  const rawIncome = toNum(row.operating_income_eur);
  const rawExpense = toNum(row.operating_expense_eur);

  const monthlyIncomeEur =
    rawIncome > 25000 ? rawIncome / 12 : rawIncome / operatingMonths;
  const monthlyExpenseEur =
    rawExpense > 25000 ? rawExpense / 12 : rawExpense / operatingMonths;

  const operatingNetEur = monthlyIncomeEur - monthlyExpenseEur;
  const monthlyCashflowAfterDebtEur = operatingNetEur - activeLoanRateEur;

  return {
    ...row,
    operating_months: operatingMonths,
    operating_income_eur: monthlyIncomeEur,
    operating_expense_eur: monthlyExpenseEur,
    operating_net_eur: operatingNetEur,
    monthly_cashflow_after_debt_eur: monthlyCashflowAfterDebtEur,
  } as EconomicsViewRow;
}

export default async function WirtschaftlichkeitPage() {
  const session = await getVerifiedImmoSession();
  if (!session) {
    return (
      <main className="mx-auto max-w-5xl p-6 text-sm text-slate-300">
        Bitte einloggen, um die Wirtschaftlichkeit einzusehen.
      </main>
    );
  }

  const supabase = getSupabaseServer();
  const [propsRes, viewRes, loansRes] = await Promise.all([
    supabase
      .schema("immo")
      .from("properties")
      .select("*")
      .eq("owner_user_id", session.userId)
      .order("created_at", { ascending: true }),
    supabase
      .schema("immo")
      .from("v_property_economics")
      .select("*")
      .eq("owner_user_id", session.userId),
    supabase
      .schema("immo")
      .from("loan_schedules")
      .select(
        "id, property_id, label, monthly_payment_eur, principal_eur, remaining_debt_eur, interest_rate_pct, initial_repayment_pct, fixed_until, is_active, start_month"
      )
      .eq("owner_user_id", session.userId)
      .order("start_month", { ascending: false }),
  ]);

  if (propsRes.error) throw new Error(propsRes.error.message);
  if (viewRes.error) throw new Error(viewRes.error.message);
  if (loansRes.error) throw new Error(loansRes.error.message);

  const initialProperty = (propsRes.data?.[0] ?? null) as PropertyRecord | null;
  const viewRows = (viewRes.data ?? []) as EconomicsViewRow[];
  const rawLoans = (loansRes.data ?? []) as Array<
    LoanRecord & { start_month?: string | null }
  >;

  const now = new Date();
  const loans: LoanRecord[] = rawLoans.map((loan) => {
    const persistedRemainingDebt =
      loan.remaining_debt_eur != null && Number.isFinite(Number(loan.remaining_debt_eur))
        ? toNum(loan.remaining_debt_eur)
        : null;

    const startDateIso = loan.start_month
      ? /^\d{4}-\d{2}$/.test(loan.start_month)
        ? `${loan.start_month}-01`
        : loan.start_month
      : initialProperty?.purchase_date ?? null;

    const principal = toNum(loan.principal_eur ?? loan.remaining_debt_eur);
    const fallback = toNum(loan.remaining_debt_eur ?? loan.principal_eur);

    const computedDebt = calculateAmortizedDebtAsOf({
      principalEur: principal,
      fallbackRemainingDebtEur: fallback,
      interestRatePct: toNum(loan.interest_rate_pct),
      monthlyPaymentEur: toNum(loan.monthly_payment_eur),
      startDateIso,
      asOfDate: now,
    });

    return {
      ...loan,
      remaining_debt_eur: loan.is_active
        ? (persistedRemainingDebt ?? computedDebt)
        : fallback,
    };
  });

  const rawEconomics =
    (initialProperty
      ? viewRows.find((r) => r.property_id === initialProperty.id)
      : undefined) ??
    viewRows[0] ??
    null;

  const initialEconomics = normalizeEconomicsViewRow(
    rawEconomics,
    loans,
    initialProperty?.purchase_date,
    now
  );

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-100">
          Wirtschaftlichkeit & Vermögensaufbau
        </h1>
        <p className="text-sm text-slate-400">
          Anschaffungskosten, Darlehens-Restschuld, AfA-Richtwert und Mehrjahres-Simulation.
        </p>
      </div>
      <EconomicsClient
        initialProperty={initialProperty}
        initialEconomics={initialEconomics}
        loans={loans}
      />
    </main>
  );
}