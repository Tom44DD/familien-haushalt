import { getSupabaseServer } from "@/lib/supabase";
import { calculateAmortizedDebtAsOf } from "@/lib/immoEconomics";

export interface LoanScheduleRow {
  id: string;
  owner_user_id: string;
  label: string;
  monthly_payment_eur: number | string;
  start_month: string; // YYYY-MM
  end_month: string | null; // YYYY-MM | null
  is_active: boolean;
}

export interface LoanSchedule {
  id: string;
  label: string;
  monthlyPaymentCents: number;
  startMonth: string;
  endMonth: string | null;
  isActive: boolean;
}

export function getCurrentYearMonth(now: Date = new Date()): string {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

export async function getOwnerLoanSchedules(userId: string): Promise<LoanSchedule[]> {
  const supabase = getSupabaseServer();
  const { data, error } = await supabase
    .schema("immo")
    .from("loan_schedules")
    .select(
      "id, owner_user_id, label, monthly_payment_eur, start_month, end_month, is_active"
    )
    .eq("owner_user_id", userId)
    .order("start_month", { ascending: false });

  if (error) throw new Error(error.message);

  return ((data ?? []) as LoanScheduleRow[]).map((r) => ({
    id: r.id,
    label: r.label,
    monthlyPaymentCents: Math.round(Number(r.monthly_payment_eur) * 100),
    startMonth: r.start_month,
    endMonth: r.end_month,
    isActive: Boolean(r.is_active),
  }));
}

export function getLoanPaymentCentsForMonth(
  schedules: LoanSchedule[],
  month: string // YYYY-MM
): number {
  let sum = 0;
  for (const s of schedules) {
    if (!s.isActive) continue;
    if (month < s.startMonth) continue;
    if (s.endMonth && month > s.endMonth) continue;
    sum += s.monthlyPaymentCents;
  }
  return sum;
}

export function estimateRemainingDebtFromSchedule(params: {
  schedule: LoanSchedule;
  principalEur: number;
  fallbackRemainingDebtEur: number;
  interestRatePct: number;
  asOfDate?: Date;
}): number {
  const { schedule, principalEur, fallbackRemainingDebtEur, interestRatePct } = params;
  if (!schedule.isActive) {
    return fallbackRemainingDebtEur > 0 ? fallbackRemainingDebtEur : principalEur;
  }

  const asOfDate = params.asOfDate ?? new Date();
  const asOfYearMonth = getCurrentYearMonth(asOfDate);

  if (asOfYearMonth < schedule.startMonth) {
    return fallbackRemainingDebtEur > 0 ? fallbackRemainingDebtEur : principalEur;
  }

  let effectiveAsOfDate = asOfDate;
  if (schedule.endMonth && /^\d{4}-\d{2}$/.test(schedule.endMonth)) {
    const [endYear, endMonth] = schedule.endMonth.split("-").map(Number);
    const endDateUtc = new Date(Date.UTC(endYear, endMonth, 0));
    if (asOfDate > endDateUtc) {
      effectiveAsOfDate = endDateUtc;
    }
  }

  const monthlyPaymentEur = schedule.monthlyPaymentCents / 100;
  const startDateIso = /^\d{4}-\d{2}$/.test(schedule.startMonth)
    ? `${schedule.startMonth}-01`
    : schedule.startMonth;

  return calculateAmortizedDebtAsOf({
    principalEur,
    fallbackRemainingDebtEur,
    interestRatePct,
    monthlyPaymentEur,
    startDateIso,
    asOfDate: effectiveAsOfDate,
  });
}