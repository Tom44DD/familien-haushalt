// src/app/api/immo/loans/route.ts
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getVerifiedImmoSession } from "@/lib/immoAuth";
import { getSupabaseServer } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const MonthSchema = z.string().regex(/^\d{4}-\d{2}$/);
const UuidSchema = z.string().uuid();
const DateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const CreateSchema = z.object({
  propertyId: UuidSchema.nullable().optional(),
  label: z.string().trim().min(1).max(120),
  monthlyPaymentEur: z.number().finite().min(0).max(1_000_000),
  principalEur: z.number().finite().min(0).max(50_000_000).nullable().optional(),
  remainingDebtEur: z.number().finite().min(0).max(50_000_000).nullable().optional(),
  interestRatePct: z.number().finite().min(0).max(100).nullable().optional(),
  initialRepaymentPct: z.number().finite().min(0).max(100).nullable().optional(),
  fixedUntil: DateSchema.nullable().optional(),
  startMonth: MonthSchema.optional(),
  endMonth: MonthSchema.nullable().optional(),
  isActive: z.boolean().optional().default(true),
});

const PatchSchema = z.object({
  id: UuidSchema,
  propertyId: UuidSchema.nullable().optional(),
  isActive: z.boolean().optional(),
  monthlyPaymentEur: z.number().finite().min(0).max(1_000_000).optional(),
  principalEur: z.number().finite().min(0).max(50_000_000).nullable().optional(),
  remainingDebtEur: z.number().finite().min(0).max(50_000_000).nullable().optional(),
  interestRatePct: z.number().finite().min(0).max(100).nullable().optional(),
  initialRepaymentPct: z.number().finite().min(0).max(100).nullable().optional(),
  fixedUntil: DateSchema.nullable().optional(),
  endMonth: MonthSchema.nullable().optional(),
  label: z.string().trim().min(1).max(120).optional(),
});

const LOAN_SELECT =
  "id, property_id, label, monthly_payment_eur, principal_eur, remaining_debt_eur, interest_rate_pct, initial_repayment_pct, fixed_until, start_month, end_month, is_active";

async function ownsProperty(
  supabase: ReturnType<typeof getSupabaseServer>,
  ownerUserId: string,
  propertyId: string
): Promise<boolean> {
  const { data, error } = await supabase
    .schema("immo")
    .from("properties")
    .select("id")
    .eq("id", propertyId)
    .eq("owner_user_id", ownerUserId)
    .maybeSingle();

  return !error && Boolean(data);
}

export async function GET() {
  const session = await getVerifiedImmoSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = getSupabaseServer();
  const { data, error } = await supabase
    .schema("immo")
    .from("loan_schedules")
    .select(LOAN_SELECT)
    .eq("owner_user_id", session.userId)
    .order("start_month", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ schedules: data ?? [] });
}

export async function POST(req: NextRequest) {
  const session = await getVerifiedImmoSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = CreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Ungültige Darlehensdaten" }, { status: 400 });
  }

  const d = parsed.data;
  const startMonth = d.startMonth ?? new Date().toISOString().slice(0, 7);
  if (d.endMonth && d.endMonth < startMonth) {
    return NextResponse.json(
      { error: "Endmonat darf nicht vor dem Startmonat liegen" },
      { status: 400 }
    );
  }

  const supabase = getSupabaseServer();
  if (d.propertyId && !(await ownsProperty(supabase, session.userId, d.propertyId))) {
    return NextResponse.json({ error: "Objekt nicht gefunden" }, { status: 404 });
  }

  const { data, error } = await supabase
    .schema("immo")
    .from("loan_schedules")
    .insert({
      owner_user_id: session.userId,
      property_id: d.propertyId ?? null,
      label: d.label,
      monthly_payment_eur: d.monthlyPaymentEur,
      principal_eur: d.principalEur ?? null,
      remaining_debt_eur: d.remainingDebtEur ?? d.principalEur ?? null,
      interest_rate_pct: d.interestRatePct ?? null,
      initial_repayment_pct: d.initialRepaymentPct ?? null,
      fixed_until: d.fixedUntil ?? null,
      start_month: startMonth,
      end_month: d.endMonth ?? null,
      is_active: d.isActive,
    })
    .select(LOAN_SELECT)
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ schedule: data }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const session = await getVerifiedImmoSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = PatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Ungültige Update-Daten" }, { status: 400 });
  }

  const d = parsed.data;
  const supabase = getSupabaseServer();

  if (d.propertyId && !(await ownsProperty(supabase, session.userId, d.propertyId))) {
    return NextResponse.json({ error: "Objekt nicht gefunden" }, { status: 404 });
  }

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (d.propertyId !== undefined) patch.property_id = d.propertyId;
  if (typeof d.isActive === "boolean") patch.is_active = d.isActive;
  if (typeof d.monthlyPaymentEur === "number") {
    patch.monthly_payment_eur = d.monthlyPaymentEur;
  }
  if (d.principalEur !== undefined) patch.principal_eur = d.principalEur;
  if (d.remainingDebtEur !== undefined) {
    patch.remaining_debt_eur = d.remainingDebtEur;
  }
  if (d.interestRatePct !== undefined) {
    patch.interest_rate_pct = d.interestRatePct;
  }
  if (d.initialRepaymentPct !== undefined) {
    patch.initial_repayment_pct = d.initialRepaymentPct;
  }
  if (d.fixedUntil !== undefined) patch.fixed_until = d.fixedUntil;
  if (d.endMonth !== undefined) patch.end_month = d.endMonth;
  if (typeof d.label === "string") patch.label = d.label;

  const { data, error } = await supabase
    .schema("immo")
    .from("loan_schedules")
    .update(patch)
    .eq("id", d.id)
    .eq("owner_user_id", session.userId)
    .select(LOAN_SELECT)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ error: "Darlehensplan nicht gefunden" }, { status: 404 });
  }

  return NextResponse.json({ schedule: data });
}

export async function DELETE(req: NextRequest) {
  const session = await getVerifiedImmoSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const id = new URL(req.url).searchParams.get("id");
  if (!id || !UuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Ungültige ID" }, { status: 400 });
  }

  const supabase = getSupabaseServer();
  const { error } = await supabase
    .schema("immo")
    .from("loan_schedules")
    .delete()
    .eq("id", id)
    .eq("owner_user_id", session.userId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}