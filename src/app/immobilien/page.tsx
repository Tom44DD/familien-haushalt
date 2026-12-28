import Link from "next/link";
import { redirect } from "next/navigation";
import { getVerifiedImmoSession } from "@/lib/immoAuth";
import { getSupabaseServer } from "@/lib/supabase";

export const dynamic = "force-dynamic";

interface ImmoJournalRow {
  id: string;
  booking_date: string;
  doc_ref: string;
  entry_type: "Einnahme" | "Ausgabe";
  category: string;
  income_eur: number | string | null;
  expense_eur: number | string | null;
  status: "Bezahlt" | "Offen";
}

const eurFormatter = new Intl.NumberFormat("de-DE", {
  style: "currency",
  currency: "EUR",
});

function toAmount(value: number | string | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

export default async function ImmobilienPage() {
  const session = await getVerifiedImmoSession();
  if (!session) {
    redirect("/immobilien/login");
  }

  const ownerUserId = process.env.IMMO_OWNER_USER_ID?.trim();
  if (!ownerUserId || session.userId.toLowerCase() !== ownerUserId.toLowerCase()) {
    redirect("/immobilien/login");
  }

  const supabase = getSupabaseServer();
  const { data: entries, error } = await supabase
    .schema("immo")
    .from("journal_entries")
    .select("id, booking_date, doc_ref, entry_type, category, income_eur, expense_eur, status")
    .eq("owner_user_id", ownerUserId)
    .order("booking_date", { ascending: false });

  if (error) {
    throw new Error(`Journal konnte nicht geladen werden: ${error.message}`);
  }

  const rows = (entries ?? []) as ImmoJournalRow[];

  let totalIncome = 0;
  let totalExpense = 0;
  let openCount = 0;

  for (const row of rows) {
    totalIncome += toAmount(row.income_eur);
    totalExpense += toAmount(row.expense_eur);
    if (row.status === "Offen") openCount += 1;
  }

  const balance = totalIncome - totalExpense;

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-6">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-neutral-800 pb-4">
        <div>
          <h1 className="text-2xl font-semibold">Immobilien – Warthaer Str. 14, WE 14</h1>
          <p className="text-sm text-neutral-400">
            Eigentümerzugang verifiziert ({session.email}) · Offene Posten: {openCount}
          </p>
        </div>
        <div className="text-right text-sm tabular-nums">
          <div>Einnahmen: {eurFormatter.format(totalIncome)}</div>
          <div>Ausgaben: {eurFormatter.format(totalExpense)}</div>
          <div className={`font-semibold ${balance < 0 ? "text-amber-400" : "text-emerald-400"}`}>
            Saldo: {eurFormatter.format(balance)}
          </div>
          <Link href="/immobilien/login" className="mt-1 inline-block text-xs underline">
            Account wechseln
          </Link>
        </div>
      </header>

      <section className="overflow-x-auto rounded border border-neutral-800">
        <table className="w-full text-left text-sm tabular-nums">
          <thead className="bg-neutral-900 text-neutral-200">
            <tr>
              <th className="p-2.5">Datum</th>
              <th className="p-2.5">Beleg</th>
              <th className="p-2.5">Kategorie</th>
              <th className="p-2.5 text-right">Einnahme</th>
              <th className="p-2.5 text-right">Ausgabe</th>
              <th className="p-2.5">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-6 text-center text-neutral-400">
                  Keine Buchungen für diesen Eigentümer-Account vorhanden.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} className="border-t border-neutral-800">
                  <td className="p-2.5 whitespace-nowrap">{r.booking_date}</td>
                  <td className="p-2.5">{r.doc_ref}</td>
                  <td className="p-2.5">{r.category}</td>
                  <td className="p-2.5 text-right whitespace-nowrap">
                    {eurFormatter.format(toAmount(r.income_eur))}
                  </td>
                  <td className="p-2.5 text-right whitespace-nowrap">
                    {eurFormatter.format(toAmount(r.expense_eur))}
                  </td>
                  <td className="p-2.5 whitespace-nowrap">{r.status}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>
    </main>
  );
}