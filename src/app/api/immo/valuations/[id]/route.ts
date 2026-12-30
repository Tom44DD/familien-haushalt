import { NextResponse } from "next/server";
import { z } from "zod";
import { getVerifiedImmoSession } from "@/lib/immoAuth";
import { getSupabaseServer } from "@/lib/supabase";

const PatchValuationSchema = z.object({
  valuedAt: z.string().date().optional(),
  estimatedValueEur: z.number().min(0).optional(),
  source: z.string().min(1).max(80).optional(),
  improvementNote: z.string().max(500).nullable().optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getVerifiedImmoSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id || id.length > 100) {
    return NextResponse.json({ error: "Invalid valuation id" }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  const parsed = PatchValuationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const d = parsed.data;
  const supabase = getSupabaseServer();

  const updatePayload: Record<string, unknown> = {};
  if (d.valuedAt !== undefined) updatePayload.valued_at = d.valuedAt;
  if (d.estimatedValueEur !== undefined)
    updatePayload.estimated_value_eur = d.estimatedValueEur;
  if (d.source !== undefined) updatePayload.source = d.source.trim();
  if (d.improvementNote !== undefined) {
    updatePayload.improvement_note = d.improvementNote?.trim()
      ? d.improvementNote.trim()
      : null;
  }

  const { data: valuation, error } = await supabase
    .schema("immo")
    .from("property_valuations")
    .update(updatePayload)
    .eq("id", id)
    .eq("owner_user_id", session.userId)
    .select()
    .single();

  if (error || !valuation) {
    return NextResponse.json(
      { error: error?.message ?? "Valuation not found" },
      { status: error ? 500 : 404 }
    );
  }

  const { data: latest } = await supabase
    .schema("immo")
    .from("property_valuations")
    .select("estimated_value_eur,valued_at")
    .eq("property_id", valuation.property_id)
    .eq("owner_user_id", session.userId)
    .order("valued_at", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (latest) {
    await supabase
      .schema("immo")
      .from("properties")
      .update({
        estimated_value_eur: Number(latest.estimated_value_eur),
        value_updated_at: `${latest.valued_at}T00:00:00.000Z`,
      })
      .eq("id", valuation.property_id)
      .eq("owner_user_id", session.userId);
  }

  return NextResponse.json({ valuation });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getVerifiedImmoSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id || id.length > 100) {
    return NextResponse.json({ error: "Invalid valuation id" }, { status: 400 });
  }

  const supabase = getSupabaseServer();

  const { data: existing, error: fetchError } = await supabase
    .schema("immo")
    .from("property_valuations")
    .select("id,property_id")
    .eq("id", id)
    .eq("owner_user_id", session.userId)
    .single();

  if (fetchError || !existing) {
    return NextResponse.json({ error: "Valuation not found" }, { status: 404 });
  }

  const { error: deleteError } = await supabase
    .schema("immo")
    .from("property_valuations")
    .delete()
    .eq("id", id)
    .eq("owner_user_id", session.userId);

  if (deleteError) {
    return NextResponse.json({ error: deleteError.message }, { status: 500 });
  }

  const { data: latest } = await supabase
    .schema("immo")
    .from("property_valuations")
    .select("estimated_value_eur,valued_at")
    .eq("property_id", existing.property_id)
    .eq("owner_user_id", session.userId)
    .order("valued_at", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (latest) {
    await supabase
      .schema("immo")
      .from("properties")
      .update({
        estimated_value_eur: Number(latest.estimated_value_eur),
        value_updated_at: `${latest.valued_at}T00:00:00.000Z`,
      })
      .eq("id", existing.property_id)
      .eq("owner_user_id", session.userId);
  }

  return NextResponse.json({ deleted: true, id });
}