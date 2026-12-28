import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getVerifiedImmoSession } from "@/lib/immoAuth";
import { getSupabaseServer } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const MonthSchema = z.string().regex(/^\d{4}-\d{2}$/);

const CreateSchema = z.object({
  label: z.string().trim().min(1).max(120),
  monthlyPaymentEur: z.number().finite().positive().max(1_000_000),
  startMonth: MonthSchema,
  endMonth: MonthSchema.nullable().optional(),
  isActive: z.boolean().optional().default(true),
});

const PatchSchema = z.object({
  id: z.string().uuid(),
  isActive: z.boolean().optional(),
  monthlyPaymentEur: z.number().finite().positive().max(1_000_000).optional(),
  endMonth: MonthSchema.nullable().optional(),
  label: z.string().trim().min(1).max(120).optional(),
});

export async function GET() {
  const session = await getVerifiedImmoSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = getSupabaseServer();
  const { data, error } = await supabase
    .schema("immo")
    .from("loan_schedules")
    .select("id, label, monthly_payment_eur, start_month, end_month, is_active")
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

  const { label, monthlyPaymentEur, startMonth, endMonth, isActive } = parsed.data;
  if (endMonth && endMonth < startMonth) {
    return NextResponse.json(
      { error: "Endmonat darf nicht vor dem Startmonat liegen" },
      { status: 400 }
    );
  }

  const supabase = getSupabaseServer();
  const { data, error } = await supabase
    .schema("immo")
    .from("loan_schedules")
    .insert({
      owner_user_id: session.userId,
      label,
      monthly_payment_eur: monthlyPaymentEur,
      start_month: startMonth,
      end_month: endMonth ?? null,
      is_active: isActive,
    })
    .select("id, label, monthly_payment_eur, start_month, end_month, is_active")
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

  const { id, isActive, monthlyPaymentEur, endMonth, label } = parsed.data;
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (typeof isActive === "boolean") patch.is_active = isActive;
  if (typeof monthlyPaymentEur === "number") patch.monthly_payment_eur = monthlyPaymentEur;
  if (endMonth !== undefined) patch.end_month = endMonth;
  if (typeof label === "string") patch.label = label;

  const supabase = getSupabaseServer();
  const { data, error } = await supabase
    .schema("immo")
    .from("loan_schedules")
    .update(patch)
    .eq("id", id)
    .eq("owner_user_id", session.userId)
    .select("id, label, monthly_payment_eur, start_month, end_month, is_active")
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
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) {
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