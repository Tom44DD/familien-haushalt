// src/app/api/immo/economics/route.ts
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getVerifiedImmoSession } from "@/lib/immoAuth";
import { getSupabaseServer } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const PropertyUpsertSchema = z.object({
  id: z.string().uuid().optional(),
  slug: z.string().trim().min(1).max(80).default("we-14-warthaer"),
  name: z.string().trim().min(1).max(160),
  address: z.string().trim().max(240).nullable().optional(),
  purchaseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  purchasePriceEur: z.number().finite().min(0).max(50_000_000),
  brokerEur: z.number().finite().min(0).max(10_000_000).default(0),
  notaryEur: z.number().finite().min(0).max(10_000_000).default(0),
  landRegistryEur: z.number().finite().min(0).max(10_000_000).default(0),
  transferTaxEur: z.number().finite().min(0).max(10_000_000).default(0),
  initialRenovationEur: z.number().finite().min(0).max(10_000_000).default(0),
  equityInvestedEur: z.number().finite().min(0).max(50_000_000).default(0),
  buildingSharePct: z.number().finite().min(0).max(100).default(80),
  afaRatePct: z.number().finite().min(0).max(100).default(2),
  estimatedValueEur: z.number().finite().min(0).max(50_000_000).nullable().optional(),
  valueUpdatedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});

export async function GET() {
  const session = await getVerifiedImmoSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = getSupabaseServer();
  const [propsRes, viewRes, loansRes, valsRes] = await Promise.all([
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
        "id, property_id, label, monthly_payment_eur, principal_eur, remaining_debt_eur, interest_rate_pct, initial_repayment_pct, fixed_until, start_month, end_month, is_active"
      )
      .eq("owner_user_id", session.userId)
      .order("start_month", { ascending: false }),
    supabase
      .schema("immo")
      .from("property_valuations")
      .select("id, property_id, valuation_date, estimated_value_eur, source, note")
      .eq("owner_user_id", session.userId)
      .order("valuation_date", { ascending: false })
      .limit(24),
  ]);

  const firstError =
    propsRes.error || viewRes.error || loansRes.error || valsRes.error;
  if (firstError) {
    return NextResponse.json({ error: firstError.message }, { status: 500 });
  }

  return NextResponse.json({
    properties: propsRes.data ?? [],
    economics: viewRes.data ?? [],
    loans: loansRes.data ?? [],
    valuations: valsRes.data ?? [],
  });
}

export async function POST(req: NextRequest) {
  const session = await getVerifiedImmoSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = PropertyUpsertSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Ungültige Objektdaten", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const supabase = getSupabaseServer();
  const nowIso = new Date().toISOString();

  const row = {
    ...(d.id ? { id: d.id } : {}),
    owner_user_id: session.userId,
    slug: d.slug,
    name: d.name,
    address: d.address ?? null,
    purchase_date: d.purchaseDate ?? null,
    purchase_price_eur: d.purchasePriceEur,
    broker_eur: d.brokerEur,
    notary_eur: d.notaryEur,
    land_registry_eur: d.landRegistryEur,
    transfer_tax_eur: d.transferTaxEur,
    initial_renovation_eur: d.initialRenovationEur,
    equity_invested_eur: d.equityInvestedEur,
    building_share_pct: d.buildingSharePct,
    afa_rate_pct: d.afaRatePct,
    estimated_value_eur: d.estimatedValueEur ?? null,
    value_updated_at:
      d.valueUpdatedAt ?? (d.estimatedValueEur != null ? nowIso.slice(0, 10) : null),
    updated_at: nowIso,
  };

  const { data: property, error } = await supabase
    .schema("immo")
    .from("properties")
    .upsert(row, { onConflict: "owner_user_id,slug" })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (typeof d.estimatedValueEur === "number" && d.estimatedValueEur > 0) {
    const valuationDate = d.valueUpdatedAt ?? nowIso.slice(0, 10);
    const { data: latestVals, error: valLookupError } = await supabase
      .schema("immo")
      .from("property_valuations")
      .select("id, valuation_date, estimated_value_eur")
      .eq("owner_user_id", session.userId)
      .eq("property_id", property.id)
      .order("valuation_date", { ascending: false })
      .order("id", { ascending: false })
      .limit(1);

    const latest = !valLookupError ? latestVals?.[0] : null;
    const isDuplicate =
      latest &&
      latest.valuation_date === valuationDate &&
      Number(latest.estimated_value_eur) === d.estimatedValueEur;

    if (!isDuplicate) {
      const { error: valInsertError } = await supabase
        .schema("immo")
        .from("property_valuations")
        .insert({
          owner_user_id: session.userId,
          property_id: property.id,
          valuation_date: valuationDate,
          estimated_value_eur: d.estimatedValueEur,
          source: "manual",
          note: "Aktualisierung über Wirtschaftlichkeits-Seite",
        });

      if (valInsertError) {
        return NextResponse.json({ error: valInsertError.message }, { status: 500 });
      }
    }
  }

  return NextResponse.json({ property }, { status: 201 });
}