import { getVerifiedImmoSession } from "@/lib/immoAuth";
import { getSupabaseServer } from "@/lib/supabase";
import {
  EconomicsClient,
  type EconomicsViewRow,
  type LoanRecord,
  type PropertyRecord,
} from "@/components/immo/EconomicsClient";

export const dynamic = "force-dynamic";

export default async function WirtschaftlichkeitPage() {
  const session = await getVerifiedImmoSession();
  if (!session) {
    return (
      <main className="mx-auto max-w-5xl p-6 text-sm text-slate-300">
        Bitte einloggen, um die Wirtschaftlichkeit einzusehen.
      </main>
    );
  }

  const supabase = getSupabaseServer();
  const [propsRes, viewRes, loansRes] = await Promise.all([
    supabase
      .schema("immo")
      .from("properties")
      .select("*")
      .eq("owner_user_id", session.userId)
      .order("created_at", { ascending: true }),
    supabase
      .schema("immo")
      .from("v_property_economics")
      .select("*")
      .eq("owner_user_id", session.userId),
    supabase
      .schema("immo")
      .from("loan_schedules")
      .select(
        "id, property_id, label, monthly_payment_eur, principal_eur, remaining_debt_eur, interest_rate_pct, initial_repayment_pct, fixed_until, is_active"
      )
      .eq("owner_user_id", session.userId)
      .order("start_month", { ascending: false }),
  ]);

  if (propsRes.error) throw new Error(propsRes.error.message);
  if (viewRes.error) throw new Error(viewRes.error.message);
  if (loansRes.error) throw new Error(loansRes.error.message);

  const initialProperty = (propsRes.data?.[0] ?? null) as PropertyRecord | null;
  const viewRows = (viewRes.data ?? []) as EconomicsViewRow[];
  const initialEconomics =
    (initialProperty
      ? viewRows.find((r) => r.property_id === initialProperty.id)
      : undefined) ??
    viewRows[0] ??
    null;
  const loans = (loansRes.data ?? []) as LoanRecord[];

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-100">
          Wirtschaftlichkeit & Vermögensaufbau
        </h1>
        <p className="text-sm text-slate-400">
          Anschaffungskosten, Darlehens-Restschuld, AfA-Richtwert und Mehrjahres-Simulation.
        </p>
      </div>
      <EconomicsClient
        initialProperty={initialProperty}
        initialEconomics={initialEconomics}
        loans={loans}
      />
    </main>
  );
}