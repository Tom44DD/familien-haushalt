import { NextRequest, NextResponse } from "next/server";
import { getVerifiedImmoSession } from "@/lib/immoAuth";
import { getSupabaseServer } from "@/lib/supabase";
import {
  buildImmoCsv,
  buildImmoDatevCsv,
  type ImmoJournalRow,
} from "@/lib/immoExport";

export const dynamic = "force-dynamic";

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
  status: "Bezahlt" | "Offen";
  note: string | null;
  receipt_name: string | null;
}

const toNum = (v: number | string | null | undefined) =>
  Number.isFinite(Number(v)) ? Number(v) : 0;

export async function GET(req: NextRequest) {
  const session = await getVerifiedImmoSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const format = searchParams.get("format") === "datev" ? "datev" : "csv";
  const year = searchParams.get("year");
  const status = searchParams.get("status");
  const entryType = searchParams.get("entryType");
  const category = searchParams.get("category");
  const q = searchParams.get("q")?.trim().toLowerCase() ?? "";

  const supabase = getSupabaseServer();
  let query = supabase
    .schema("immo")
    .from("journal_entries")
    .select(
      "id,booking_date,doc_ref,entry_type,category,unit,income_eur,expense_eur,allocatable,status,note,receipt_name"
    )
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

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  let dbRows = (data ?? []) as DbJournalRow[];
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
    return {
      id: r.id,
      entry_date: r.booking_date,
      reference: r.doc_ref,
      category: r.category,
      entry_type: isIncome ? "income" : "expense",
      allocatable: Boolean(r.allocatable),
      status: r.status === "Bezahlt" ? "paid" : "open",
      amount_cents: Math.round(eurAmount * 100),
      notes: r.note,
      receipt_name: r.receipt_name,
    };
  });

  const stamp = new Date().toISOString().slice(0, 10);
  const payload = format === "datev" ? buildImmoDatevCsv(rows) : buildImmoCsv(rows);
  const filename =
    format === "datev"
      ? `warthaer-14-we14-datev-${stamp}.csv`
      : `warthaer-14-we14-journal-${stamp}.csv`;

  return new NextResponse(payload, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}