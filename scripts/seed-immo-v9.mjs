import { createClient } from "@supabase/supabase-js";

const url = (process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL)?.trim();
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
const ownerUserId = process.env.IMMO_OWNER_USER_ID?.trim();

if (!url || !serviceRoleKey || !ownerUserId) {
  console.error("Missing SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, or IMMO_OWNER_USER_ID");
  process.exit(1);
}

const supabase = createClient(url, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const entries = [
  {
    owner_user_id: ownerUserId,
    booking_date: "2026-03-25",
    doc_ref: "H 979/0/1-2026",
    entry_type: "Ausgabe",
    category: "Notar Kauf",
    unit: "WE 14 Gesamt",
    income_eur: 0,
    expense_eur: 1543.05,
    allocatable: false,
    status: "Bezahlt",
    note: "Anschaffungsnebenkosten",
  },
  {
    owner_user_id: ownerUserId,
    booking_date: "2026-03-25",
    doc_ref: "H 980/0/1-2026",
    entry_type: "Ausgabe",
    category: "Notar Grundschuld",
    unit: "WE 14 Gesamt",
    income_eur: 0,
    expense_eur: 594.03,
    allocatable: false,
    status: "Bezahlt",
    note: "Finanzierungskosten",
  },
  {
    owner_user_id: ownerUserId,
    booking_date: "2026-07-20",
    doc_ref: "RG 820120119280 / KSB 613260865209",
    entry_type: "Ausgabe",
    category: "Grundbuch Grundschuld",
    unit: "WE 14 Gesamt",
    income_eur: 0,
    expense_eur: 581.50,
    allocatable: false,
    status: "Bezahlt",
    note: "Landesjustizkasse Chemnitz, Az. CADD-3577-2",
  },
  {
    owner_user_id: ownerUserId,
    booking_date: "2026-11-04",
    doc_ref: "WARTHA14_Monatsabrechnung_11-26.pdf",
    entry_type: "Einnahme",
    category: "WG-Auszahlung",
    unit: "WG + Kellerabteil",
    income_eur: 585.99,
    expense_eur: 0,
    allocatable: false,
    status: "Bezahlt",
    note: "Auszahlung 11/26 (nach 70 € Verwalter, 194,01 € WEG)",
  },
  {
    owner_user_id: ownerUserId,
    booking_date: "2026-12-09",
    doc_ref: "WARTHA14_Monatsabrechnung_12-26.pdf",
    entry_type: "Einnahme",
    category: "WG-Auszahlung",
    unit: "WG + Kellerabteil",
    income_eur: 585.99,
    expense_eur: 0,
    allocatable: false,
    status: "Bezahlt",
    note: "Auszahlung 12/26 (nach 70 € Verwalter, 194,01 € WEG)",
  },
];

const { error } = await supabase
  .schema("immo")
  .from("journal_entries")
  .upsert(entries, { onConflict: "doc_ref" });

if (error) {
  console.error(error);
  process.exit(1);
}

console.log("Seed OK:", entries.length, "Einträge in immo.journal_entries");