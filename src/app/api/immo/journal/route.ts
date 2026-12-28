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
});

export async function GET() {
  const session = await getVerifiedImmoSession();
  if (!session) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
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
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsed = CreateImmoEntrySchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const d = parsed.data;
  const supabase = getSupabaseServer();

  const { data, error } = await supabase
    .schema("immo")
    .from("journal_entries")
    .insert({
      owner_user_id: session.userId,
      booking_date: d.bookingDate,
      doc_ref: d.docRef,
      entry_type: d.entryType,
      category: d.category,
      unit: d.unit,
      income_eur: d.entryType === "Einnahme" ? d.amountEur : 0,
      expense_eur: d.entryType === "Ausgabe" ? d.amountEur : 0,
      allocatable: d.allocatable,
      status: d.status,
      note: d.note ?? null,
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(data, { status: 201 });
}