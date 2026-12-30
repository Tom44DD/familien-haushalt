import { NextResponse } from "next/server";
import { z } from "zod";
import { getVerifiedImmoSession } from "@/lib/immoAuth";
import { getSupabaseServer } from "@/lib/supabase";

const CreateImmoEntrySchema = z.object({
  bookingDate: z.string().date(),
  docRef: z.string().min(1).max(120),
  entryType: z.enum(["Einnahme", "Ausgabe"]),
  category: z.string().min(1).max(80),
  unit: z.string().min(1).max(80).default("WE 14 Gesamt"),
  amountEur: z.number().positive(),
  allocatable: z.boolean().default(false),
  status: z.enum(["Bezahlt", "Offen"]).default("Offen"),
  note: z.string().max(500).optional(),
  receiptRequired: z.boolean().optional(),
  receiptMissing: z.boolean().optional(),
});

function isCapexCategory(category: string): boolean {
  return /capex|renov|sanier|anschaff|notar|grundbuch|makler|grunderwerb/i.test(
    category
  );
}

export async function GET() {
  const session = await getVerifiedImmoSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = getSupabaseServer();
  const { data, error } = await supabase
    .schema("immo")
    .from("journal_entries")
    .select("*")
    .eq("owner_user_id", session.userId)
    .order("booking_date", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(data);
}

export async function POST(req: Request) {
  const session = await getVerifiedImmoSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = CreateImmoEntrySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const d = parsed.data;
  const supabase = getSupabaseServer();

  const effectiveReceiptRequired =
    d.receiptRequired ?? (d.entryType === "Ausgabe" || isCapexCategory(d.category));
  const effectiveReceiptMissing = d.receiptMissing ?? effectiveReceiptRequired;

  const insertPayload: Record<string, unknown> = {
    owner_user_id: session.userId,
    booking_date: d.bookingDate,
    doc_ref: d.docRef.trim(),
    entry_type: d.entryType,
    category: d.category.trim(),
    unit: d.unit.trim(),
    income_eur: d.entryType === "Einnahme" ? d.amountEur : 0,
    expense_eur: d.entryType === "Ausgabe" ? d.amountEur : 0,
    allocatable: d.allocatable,
    status: d.status,
    note: d.note?.trim() ? d.note.trim() : null,
  };

  if (d.receiptRequired !== undefined || d.receiptMissing !== undefined) {
    insertPayload.receipt_required = effectiveReceiptRequired;
    insertPayload.receipt_missing = effectiveReceiptMissing;
  }

  let { data, error } = await supabase
    .schema("immo")
    .from("journal_entries")
    .insert(insertPayload)
    .select()
    .single();

  if (
    error &&
    (error.code === "42703" ||
      /receipt_required|receipt_missing/i.test(error.message ?? ""))
  ) {
    const fallbackPayload = {
      owner_user_id: session.userId,
      booking_date: d.bookingDate,
      doc_ref: d.docRef.trim(),
      entry_type: d.entryType,
      category: d.category.trim(),
      unit: d.unit.trim(),
      income_eur: d.entryType === "Einnahme" ? d.amountEur : 0,
      expense_eur: d.entryType === "Ausgabe" ? d.amountEur : 0,
      allocatable: d.allocatable,
      status: d.status,
      note: d.note?.trim() ? d.note.trim() : null,
    };
    const retry = await supabase
      .schema("immo")
      .from("journal_entries")
      .insert(fallbackPayload)
      .select()
      .single();
    data = retry.data;
    error = retry.error;
  }

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(data, { status: 201 });
}