import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getVerifiedImmoSession } from "@/lib/immoAuth";
import { getSupabaseServer } from "@/lib/supabase";
import {
  ALLOWED_RECEIPT_MIME,
  buildReceiptStoragePath,
  IMMO_RECEIPT_BUCKET,
  MAX_RECEIPT_BYTES,
} from "@/lib/immoReceipt";

export const dynamic = "force-dynamic";

const UuidSchema = z.string().uuid();

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getVerifiedImmoSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!UuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Invalid entry id" }, { status: 400 });
  }

  const supabase = getSupabaseServer();
  const { data: entry, error } = await supabase
    .schema("immo")
    .from("journal_entries")
    .select("id, receipt_path, receipt_name")
    .eq("id", id)
    .eq("owner_user_id", session.userId)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (!entry?.receipt_path) {
    return NextResponse.json({ error: "Beleg nicht gefunden" }, { status: 404 });
  }

  const { data: signed, error: signError } = await supabase.storage
    .from(IMMO_RECEIPT_BUCKET)
    .createSignedUrl(entry.receipt_path, 120, {
      download: entry.receipt_name ?? true,
    });

  if (signError || !signed?.signedUrl) {
    return NextResponse.json(
      { error: signError?.message ?? "Signierte URL fehlgeschlagen" },
      { status: 500 }
    );
  }

  return NextResponse.json({ url: signed.signedUrl });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getVerifiedImmoSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!UuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Invalid entry id" }, { status: 400 });
  }

  const formData = await req.formData().catch(() => null);
  const file = formData?.get("file");

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Datei fehlt" }, { status: 400 });
  }
  if (!ALLOWED_RECEIPT_MIME.has(file.type)) {
    return NextResponse.json(
      { error: "Nur PDF, JPG, PNG oder WEBP sind erlaubt" },
      { status: 400 }
    );
  }
  if (file.size <= 0 || file.size > MAX_RECEIPT_BYTES) {
    return NextResponse.json(
      { error: "Datei muss zwischen 1 Byte und 10 MB groß sein" },
      { status: 400 }
    );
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
    return NextResponse.json({ error: "Buchung nicht gefunden" }, { status: 404 });
  }

  const storagePath = buildReceiptStoragePath(session.userId, id, file.name);
  const buffer = Buffer.from(await file.arrayBuffer());

  const { error: uploadError } = await supabase.storage
    .from(IMMO_RECEIPT_BUCKET)
    .upload(storagePath, buffer, {
      contentType: file.type,
      upsert: false,
    });

  if (uploadError) {
    return NextResponse.json({ error: uploadError.message }, { status: 500 });
  }

  const { data: updated, error: updateError } = await supabase
    .schema("immo")
    .from("journal_entries")
    .update({
      receipt_path: storagePath,
      receipt_name: file.name,
      receipt_mime: file.type,
      receipt_size: file.size,
      receipt_uploaded_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("owner_user_id", session.userId)
    .select("id, receipt_path, receipt_name, receipt_mime, receipt_size, receipt_uploaded_at")
    .single();

  if (updateError) {
    await supabase.storage.from(IMMO_RECEIPT_BUCKET).remove([storagePath]);
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  const oldPath = existing.receipt_path;
  if (oldPath && oldPath !== storagePath) {
    const { error: removeOldError } = await supabase.storage
      .from(IMMO_RECEIPT_BUCKET)
      .remove([oldPath]);

    if (removeOldError) {
      console.warn(
        "[POST /api/immo/journal/[id]/receipt] old receipt cleanup failed:",
        removeOldError.message
      );
    }
  }

  return NextResponse.json({ receipt: updated }, { status: 201 });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getVerifiedImmoSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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
    return NextResponse.json({ error: "Buchung nicht gefunden" }, { status: 404 });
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

  const { error: updateError } = await supabase
    .schema("immo")
    .from("journal_entries")
    .update({
      receipt_path: null,
      receipt_name: null,
      receipt_mime: null,
      receipt_size: null,
      receipt_uploaded_at: null,
    })
    .eq("id", id)
    .eq("owner_user_id", session.userId);

  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}