import { NextResponse } from "next/server";
import { z } from "zod";
import { getVerifiedImmoSession } from "@/lib/immoAuth";
import { getSupabaseServer } from "@/lib/supabase";

const PatchImmoEntrySchema = z.object({
  bookingDate: z.string().date().optional(),
  docRef: z.string().min(1).max(120).optional(),
  entryType: z.enum(["Einnahme", "Ausgabe"]).optional(),
  category: z.string().min(1).max(80).optional(),
  unit: z.string().min(1).max(80).optional(),
  amountEur: z.number().positive().optional(),
  allocatable: z.boolean().optional(),
  retainedByManagement: z.boolean().optional(),
  retained_by_management: z.boolean().optional(),
  status: z.enum(["Bezahlt", "Offen"]).optional(),
  note: z.string().max(500).nullable().optional(),
  receiptRequired: z.boolean().optional(),
  receiptMissing: z.boolean().optional(),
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
    return NextResponse.json({ error: "Invalid entry id" }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = PatchImmoEntrySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const d = parsed.data;
  const supabase = getSupabaseServer();

  // Bestehende Zeile laden, damit bei Teil-Updates (z. B. nur Kategorie oder nur Betrag)
  // income_eur / expense_eur konsistent bleiben.
  const { data: existing, error: fetchError } = await supabase
    .schema("immo")
    .from("journal_entries")
    .select("*")
    .eq("id", id)
    .eq("owner_user_id", session.userId)
    .single();

  if (fetchError || !existing) {
    return NextResponse.json({ error: "Entry not found" }, { status: 404 });
  }

  const currentType: "Einnahme" | "Ausgabe" =
    d.entryType ?? (Number(existing.income_eur) > 0 ? "Einnahme" : "Ausgabe");

  const currentAmount =
    d.amountEur ??
    (currentType === "Einnahme"
      ? Number(existing.income_eur) || Number(existing.expense_eur)
      : Number(existing.expense_eur) || Number(existing.income_eur));

  const updatePayload: Record<string, unknown> = {
    income_eur: currentType === "Einnahme" ? currentAmount : 0,
    expense_eur: currentType === "Ausgabe" ? currentAmount : 0,
  };

  const nextRetained =
    d.retainedByManagement !== undefined
      ? d.retainedByManagement
      : d.retained_by_management;

  if (d.bookingDate !== undefined) updatePayload.booking_date = d.bookingDate;
  if (d.docRef !== undefined) updatePayload.doc_ref = d.docRef.trim();
  if (d.category !== undefined) updatePayload.category = d.category.trim();
  if (d.unit !== undefined) updatePayload.unit = d.unit.trim();
  if (d.allocatable !== undefined) updatePayload.allocatable = d.allocatable;
  if (nextRetained !== undefined) {
    updatePayload.retained_by_management = nextRetained;
  }
  if (d.status !== undefined) updatePayload.status = d.status;
  if (d.note !== undefined) {
    updatePayload.note = d.note && d.note.trim() ? d.note.trim() : null;
  }
  if (d.receiptRequired !== undefined) updatePayload.receipt_required = d.receiptRequired;
  if (d.receiptMissing !== undefined) updatePayload.receipt_missing = d.receiptMissing;

  const { data, error } = await supabase
    .schema("immo")
    .from("journal_entries")
    .update(updatePayload)
    .eq("id", id)
    .eq("owner_user_id", session.userId)
    .select()
    .single();

  if (error) {
    if (
      error.code === "42703" ||
      /receipt_required|receipt_missing|retained_by_management/i.test(
        error.message ?? ""
      )
    ) {
      return NextResponse.json(
        {
          error:
            "Spalten receipt_required / receipt_missing / retained_by_management fehlen in immo.journal_entries.",
        },
        { status: 400 }
      );
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(data);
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
    return NextResponse.json({ error: "Invalid entry id" }, { status: 400 });
  }

  const supabase = getSupabaseServer();
  const { error } = await supabase
    .schema("immo")
    .from("journal_entries")
    .delete()
    .eq("id", id)
    .eq("owner_user_id", session.userId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ deleted: true, id });
}