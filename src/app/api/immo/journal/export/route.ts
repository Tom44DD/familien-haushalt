import { NextRequest, NextResponse } from "next/server";
import { getVerifiedImmoSession } from "@/lib/immoAuth";
import { getSupabaseServer } from "@/lib/supabase";
import {
  buildImmoCsv,
  buildImmoDatevCsv,
  type ImmoJournalRow,
} from "@/lib/immoExport";

export const dynamic = "force-dynamic";

type ExportProfile = "tax_advisor" | "utility_settlement";

interface DbJournalRow {
  id: string;
  booking_date: string;
  doc_ref: string | null;
  entry_type: "Einnahme" | "Ausgabe";
  category: string;
  unit: string | null;
  income_eur: number | string | null;
  expense_eur: number | string | null;
  allocatable: boolean | null;
  retained_by_management?: boolean | null;
  status: "Bezahlt" | "Offen";
  note: string | null;
  receipt_path?: string | null;
  receipt_name: string | null;
  receipt_required?: boolean | null;
  receipt_missing?: boolean | null;
}

const toNum = (v: number | string | null | undefined) =>
  Number.isFinite(Number(v)) ? Number(v) : 0;

function isCapexCategory(category: string): boolean {
  return /capex|renov|sanier|anschaff|notar|grundbuch|makler|grunderwerb/i.test(
    category
  );
}

function isReceiptRequiredRow(row: DbJournalRow): boolean {
  if (typeof row.receipt_required === "boolean") return row.receipt_required;
  return row.entry_type === "Ausgabe" || isCapexCategory(row.category);
}

function isReceiptMissingRow(row: DbJournalRow): boolean {
  const hasReceipt = Boolean(row.receipt_path || row.receipt_name);
  if (typeof row.receipt_missing === "boolean") {
    return row.receipt_missing && !hasReceipt;
  }
  return isReceiptRequiredRow(row) && !hasReceipt;
}

function isRetainedByManagementRow(row: DbJournalRow): boolean {
  return Boolean(row.retained_by_management);
}

function parseExportProfile(raw: string | null): ExportProfile {
  return raw === "utility_settlement" ? "utility_settlement" : "tax_advisor";
}

export async function GET(req: NextRequest) {
  const session = await getVerifiedImmoSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const format = searchParams.get("format") === "datev" ? "datev" : "csv";
  const profile = parseExportProfile(searchParams.get("profile"));
  const year = searchParams.get("year");
  const status = searchParams.get("status");
  const entryType = searchParams.get("entryType");
  const category = searchParams.get("category");
  const allocatableParam = searchParams.get("allocatable");
  const receiptRequiredParam = searchParams.get("receiptRequired");
  const receiptMissingParam = searchParams.get("receiptMissing");
  const includeRetainedParam = searchParams.get("includeRetained");
  const retainedOnlyParam = searchParams.get("retainedOnly");
  const q = searchParams.get("q")?.trim().toLowerCase() ?? "";

  const supabase = getSupabaseServer();

  const selectWithFlags =
    "id,booking_date,doc_ref,entry_type,category,unit,income_eur,expense_eur,allocatable,retained_by_management,status,note,receipt_path,receipt_name,receipt_required,receipt_missing";
  const selectFallback =
    "id,booking_date,doc_ref,entry_type,category,unit,income_eur,expense_eur,allocatable,status,note,receipt_path,receipt_name";

  const buildQuery = (columns: string) => {
    let query = supabase
      .schema("immo")
      .from("journal_entries")
      .select(columns)
      .eq("owner_user_id", session.userId)
      .order("booking_date", { ascending: false });

    if (year && /^\d{4}$/.test(year)) {
      query = query
        .gte("booking_date", `${year}-01-01`)
        .lte("booking_date", `${year}-12-31`);
    }
    if (status === "Offen" || status === "Bezahlt") {
      query = query.eq("status", status);
    }
    if (entryType === "Einnahme" || entryType === "Ausgabe") {
      query = query.eq("entry_type", entryType);
    }
    if (category && category !== "all") {
      query = query.eq("category", category);
    }
    if (allocatableParam === "true" || profile === "utility_settlement") {
      query = query.eq("allocatable", true);
    }
    return query;
  };

  let { data, error } = await buildQuery(selectWithFlags);
  if (
    error &&
    (error.code === "42703" ||
      /receipt_required|receipt_missing|retained_by_management/i.test(
        error.message ?? ""
      ))
  ) {
    const retry = await buildQuery(selectFallback);
    data = retry.data;
    error = retry.error;
  }

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  let dbRows = (data ?? []) as unknown as DbJournalRow[];

  if (retainedOnlyParam === "true") {
    dbRows = dbRows.filter((r) => isRetainedByManagementRow(r));
  } else if (includeRetainedParam !== "true") {
    dbRows = dbRows.filter((r) => !isRetainedByManagementRow(r));
  }

  if (profile === "utility_settlement") {
    dbRows = dbRows.filter((r) => Boolean(r.allocatable));
  }
  if (receiptRequiredParam === "true") {
    dbRows = dbRows.filter((r) => isReceiptRequiredRow(r));
  }
  if (receiptMissingParam === "true") {
    dbRows = dbRows.filter((r) => isReceiptMissingRow(r));
  }
  if (q) {
    dbRows = dbRows.filter(
      (r) =>
        (r.doc_ref ?? "").toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        (r.unit ?? "").toLowerCase().includes(q) ||
        (r.note ?? "").toLowerCase().includes(q) ||
        (r.receipt_name ?? "").toLowerCase().includes(q)
    );
  }

  const rows: ImmoJournalRow[] = dbRows.map((r) => {
    const isIncome = r.entry_type === "Einnahme";
    const eurAmount = isIncome ? toNum(r.income_eur) : toNum(r.expense_eur);
    const required = isReceiptRequiredRow(r);
    const missing = isReceiptMissingRow(r);
    const retained = isRetainedByManagementRow(r);

    return {
      id: r.id,
      entry_date: r.booking_date,
      reference: r.doc_ref,
      category: r.category,
      entry_type: isIncome ? "income" : "expense",
      allocatable: Boolean(r.allocatable),
      retained_by_management: retained,
      status: r.status === "Bezahlt" ? "paid" : "open",
      amount_cents: Math.round(eurAmount * 100),
      notes: r.note,
      receipt_name: r.receipt_name,
      receipt_required: required,
      receipt_missing: missing,
    } as ImmoJournalRow;
  });

  const stamp = new Date().toISOString().slice(0, 10);
  const rawPayload =
    format === "datev"
      ? buildImmoDatevCsv(rows, { profile })
      : buildImmoCsv(rows, { profile });
  const payload = rawPayload.startsWith("\uFEFF")
    ? rawPayload
    : `\uFEFF${rawPayload}`;
  const profileSlug =
    retainedOnlyParam === "true"
      ? "einbehalte"
      : profile === "utility_settlement"
        ? "nebenkosten"
        : "steuerberater";
  const filename =
    format === "datev"
      ? `warthaer-14-we14-${profileSlug}-datev-${stamp}.csv`
      : `warthaer-14-we14-${profileSlug}-journal-${stamp}.csv`;

  return new NextResponse(payload, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}