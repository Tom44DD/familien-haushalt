// src/app/api/immo/journal/[id]/route.ts
import { NextResponse } from "next/server";
import { z } from "zod";
import { getVerifiedImmoSession } from "@/lib/immoAuth";
import { getSupabaseServer } from "@/lib/supabase";
import { IMMO_RECEIPT_BUCKET } from "@/lib/immoReceipt";

const PatchImmoEntrySchema = z.object({
  status: z.enum(["Bezahlt", "Offen"]),
});

const UuidSchema = z.string().uuid();

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getVerifiedImmoSession();
  if (!session) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  if (!UuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Invalid entry id" }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  const parsed = PatchImmoEntrySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const supabase = getSupabaseServer();
  const { data, error } = await supabase
    .schema("immo")
    .from("journal_entries")
    .update({ status: parsed.data.status })
    .eq("id", id)
    .eq("owner_user_id", session.userId)
    .select()
    .single();

  if (error) {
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
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  if (!UuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Invalid entry id" }, { status: 400 });
  }

  const supabase = getSupabaseServer();

  const { data: existing, error: fetchError } = await supabase
    .schema("immo")
    .from("journal_entries")
    .select("id, receipt_path")
    .eq("id", id)
    .eq("owner_user_id", session.userId)
    .maybeSingle();

  if (fetchError) {
    return NextResponse.json({ error: fetchError.message }, { status: 500 });
  }

  if (!existing) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (existing.receipt_path) {
    const { error: storageError } = await supabase.storage
      .from(IMMO_RECEIPT_BUCKET)
      .remove([existing.receipt_path]);

    if (storageError) {
      return NextResponse.json(
        { error: `Storage cleanup failed: ${storageError.message}` },
        { status: 500 }
      );
    }
  }

  const { data: deletedRows, error } = await supabase
    .schema("immo")
    .from("journal_entries")
    .delete()
    .eq("id", id)
    .eq("owner_user_id", session.userId)
    .select("id");

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (!deletedRows || deletedRows.length === 0) {
    return NextResponse.json(
      { error: "Eintrag konnte nicht gelöscht werden (kein Datensatz entfernt)." },
      { status: 404 }
    );
  }

  return NextResponse.json({ deleted: true, id: deletedRows[0].id });
}