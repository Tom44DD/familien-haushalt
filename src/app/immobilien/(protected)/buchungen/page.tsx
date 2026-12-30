import { redirect } from "next/navigation";
import { getVerifiedImmoSession } from "@/lib/immoAuth";
import { getSupabaseServer } from "@/lib/supabase";
import {
  JournalTableClient,
  type ImmoJournalRow,
} from "@/components/immo/JournalTableClient";

export const dynamic = "force-dynamic";

export default async function BuchungenPage() {
  const session = await getVerifiedImmoSession();
  if (!session) {
    redirect("/immobilien/login");
  }

  const supabase = getSupabaseServer();

  const { data, error } = await supabase
    .schema("immo")
    .from("journal_entries")
    .select("*")
    .eq("owner_user_id", session.userId)
    .order("booking_date", { ascending: false });

  if (error) throw new Error(error.message);

  const rows = (data ?? []) as ImmoJournalRow[];
  const tableKey = rows
    .map(
      (r) =>
        `${r.id}:${r.booking_date}:${r.doc_ref}:${r.status}:${r.retained_by_management ? 1 : 0}:${r.receipt_path ?? ""}`
    )
    .join("|");

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Einnahmen & Ausgaben</h1>
        <p className="text-sm text-slate-400">
          Vollständiges Journal für Warthaer Str. 14, WE 14 inklusive WG- und Umlage-Kennzeichen.
        </p>
      </div>
      <JournalTableClient key={tableKey} initialRows={rows} />
    </section>
  );
}