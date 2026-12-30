import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getVerifiedImmoSession } from "@/lib/immoAuth";
import { getSupabaseServer } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const CreateValuationSchema = z.object({
  propertyId: z.string().uuid(),
  valuedAt: z.string().date().optional(),
  estimatedValueEur: z.number().min(0),
  source: z.string().min(1).max(80).default("manuell"),
  improvementNote: z.string().max(500).nullable().optional(),
});

export async function GET(req: NextRequest) {
  const session = await getVerifiedImmoSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const propertyId = req.nextUrl.searchParams.get("propertyId");
  const supabase = getSupabaseServer();

  let query = supabase
    .schema("immo")
    .from("property_valuations")
    .select("*")
    .eq("owner_user_id", session.userId)
    .order("valued_at", { ascending: false })
    .order("created_at", { ascending: false });

  if (propertyId) {
    query = query.eq("property_id", propertyId);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ valuations: data ?? [] });
}

export async function POST(req: NextRequest) {
  const session = await getVerifiedImmoSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = CreateValuationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const d = parsed.data;
  const valuedAt = d.valuedAt ?? new Date().toISOString().slice(0, 10);
  const improvementNote = d.improvementNote?.trim() ? d.improvementNote.trim() : null;

  const supabase = getSupabaseServer();

  const { data: valuation, error: insertError } = await supabase
    .schema("immo")
    .from("property_valuations")
    .insert({
      property_id: d.propertyId,
      owner_user_id: session.userId,
      valued_at: valuedAt,
      estimated_value_eur: d.estimatedValueEur,
      source: d.source.trim(),
      improvement_note: improvementNote,
    })
    .select()
    .single();

  if (insertError) {
    return NextResponse.json({ error: insertError.message }, { status: 500 });
  }

  const { error: propError } = await supabase
    .schema("immo")
    .from("properties")
    .update({
      estimated_value_eur: d.estimatedValueEur,
      value_updated_at: `${valuedAt}T00:00:00.000Z`,
    })
    .eq("id", d.propertyId)
    .eq("owner_user_id", session.userId);

  if (propError) {
    return NextResponse.json({ error: propError.message }, { status: 500 });
  }

  return NextResponse.json({ valuation }, { status: 201 });
}