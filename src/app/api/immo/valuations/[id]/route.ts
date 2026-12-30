import { NextResponse } from "next/server";
import { z } from "zod";
import { getVerifiedImmoSession } from "@/lib/immoAuth";
import { getSupabaseServer } from "@/lib/supabase";

const PatchValuationSchema = z.object({
  valuedAt: z.string().date().optional(),
  estimatedValueEur: z.number().min(0).optional(),
  source: z.string().min(1).max(80).optional(),
  improvementNote: z.string().max(500).nullable().optional(),
  applyToProperty: z.boolean().optional(),
});

const UuidSchema = z.string().uuid();

function parseValuationId(rawId: string): string | null {
  const id = rawId.trim();
  return UuidSchema.safeParse(id).success ? id : null;
}

async function syncPropertyLatestValuation(
  supabase: ReturnType<typeof getSupabaseServer>,
  propertyId: string,
  ownerUserId: string,
  forcedValuation?: { estimated_value_eur: number; valued_at: string }
) {
  let latest = forcedValuation ?? null;

  if (!latest) {
    const { data, error: latestError } = await supabase
      .schema("immo")
      .from("property_valuations")
      .select("estimated_value_eur,valued_at")
      .eq("property_id", propertyId)
      .eq("owner_user_id", ownerUserId)
      .order("valued_at", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (latestError) {
      return { property: null, error: latestError.message };
    }
    latest = data ?? null;
  }

  const updateRow = latest
    ? {
        estimated_value_eur: Number(latest.estimated_value_eur),
        value_updated_at: String(latest.valued_at).slice(0, 10),
        updated_at: new Date().toISOString(),
      }
    : {
        estimated_value_eur: null,
        value_updated_at: null,
        updated_at: new Date().toISOString(),
      };

  const { data: property, error: propError } = await supabase
    .schema("immo")
    .from("properties")
    .update(updateRow)
    .eq("id", propertyId)
    .eq("owner_user_id", ownerUserId)
    .select("*")
    .maybeSingle();

  return { property: property ?? null, error: propError?.message ?? null };
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getVerifiedImmoSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: rawId } = await context.params;
  const id = parseValuationId(rawId);
  if (!id) {
    return NextResponse.json({ error: "Invalid valuation id" }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  const parsed = PatchValuationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const d = parsed.data;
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

  const supabase = getSupabaseServer();

  let valuation: Record<string, unknown> | null = null;

  if (Object.keys(updatePayload).length > 0) {
    const { data, error } = await supabase
      .schema("immo")
      .from("property_valuations")
      .update(updatePayload)
      .eq("id", id)
      .eq("owner_user_id", session.userId)
      .select()
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    if (!data) {
      return NextResponse.json({ error: "Valuation not found" }, { status: 404 });
    }
    valuation = data as Record<string, unknown>;
  } else if (d.applyToProperty) {
    const { data, error } = await supabase
      .schema("immo")
      .from("property_valuations")
      .select()
      .eq("id", id)
      .eq("owner_user_id", session.userId)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    if (!data) {
      return NextResponse.json({ error: "Valuation not found" }, { status: 404 });
    }
    valuation = data as Record<string, unknown>;
  } else {
    return NextResponse.json(
      { error: "No fields provided for update" },
      { status: 400 }
    );
  }

  const syncResult = await syncPropertyLatestValuation(
    supabase,
    String(valuation.property_id),
    session.userId,
    d.applyToProperty
      ? {
          estimated_value_eur: Number(valuation.estimated_value_eur),
          valued_at: String(valuation.valued_at),
        }
      : undefined
  );
  if (syncResult.error) {
    return NextResponse.json({ error: syncResult.error }, { status: 500 });
  }

  return NextResponse.json({ valuation, property: syncResult.property });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getVerifiedImmoSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: rawId } = await context.params;
  const id = parseValuationId(rawId);
  if (!id) {
    return NextResponse.json({ error: "Invalid valuation id" }, { status: 400 });
  }

  const supabase = getSupabaseServer();

  const { data: existing, error: fetchError } = await supabase
    .schema("immo")
    .from("property_valuations")
    .select("id,property_id")
    .eq("id", id)
    .eq("owner_user_id", session.userId)
    .maybeSingle();

  if (fetchError) {
    return NextResponse.json({ error: fetchError.message }, { status: 500 });
  }
  if (!existing) {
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

  const syncResult = await syncPropertyLatestValuation(
    supabase,
    existing.property_id,
    session.userId
  );
  if (syncResult.error) {
    return NextResponse.json({ error: syncResult.error }, { status: 500 });
  }

  return NextResponse.json({ deleted: true, id, property: syncResult.property });
}