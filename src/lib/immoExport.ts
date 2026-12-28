export type ImmoJournalRow = {
  id: string;
  entry_date: string;
  reference: string | null;
  category: string;
  entry_type: "income" | "expense";
  allocatable: boolean;
  status: "open" | "paid";
  amount_cents: number;
  notes: string | null;
  receipt_name?: string | null;
};

const DATEV_ACCOUNT_MAP: Record<string, { account: string; bu?: string }> = {
  "WG-Auszahlung": { account: "4110" },
  "Grundbuch Grundschuld": { account: "2120" },
  "Notar Kauf": { account: "2120" },
  "Notar Grundschuld": { account: "2120" },
  Sonstiges: { account: "4990" },
};

const CONTRA_ACCOUNT = "1200"; // Bank / Verrechnungskonto (vorher mit Steuerberater abgleichen)

function escapeCsvField(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replaceAll('"', '""')}"`;
}

function formatEurComma(amountCents: number): string {
  return (amountCents / 100).toFixed(2).replace(".", ",");
}

function formatDatevDate(isoDate: string): string {
  // YYYY-MM-DD -> TTMM
  const parts = isoDate.split("-");
  if (parts.length !== 3) return "0101";
  return `${parts[2]}${parts[1]}`;
}

export function buildImmoCsv(rows: ImmoJournalRow[]): string {
  const header = [
    "datum",
    "beleg",
    "kategorie",
    "typ",
    "umlagefaehig",
    "status",
    "betrag_eur",
    "belegdatei",
    "notiz",
  ].join(";");

  const lines = rows.map((row) =>
    [
      escapeCsvField(row.entry_date),
      escapeCsvField(row.reference ?? ""),
      escapeCsvField(row.category),
      escapeCsvField(row.entry_type === "income" ? "Einnahme" : "Ausgabe"),
      escapeCsvField(row.allocatable ? "Ja" : "Nein"),
      escapeCsvField(row.status === "paid" ? "Bezahlt" : "Offen"),
      escapeCsvField(formatEurComma(row.amount_cents)),
      escapeCsvField(row.receipt_name ?? ""),
      escapeCsvField(row.notes ?? ""),
    ].join(";")
  );

  return `\uFEFF${[header, ...lines].join("\r\n")}`;
}

export function buildImmoDatevCsv(rows: ImmoJournalRow[]): string {
  const header = [
    "Umsatz (ohne Soll/Haben-Kz)",
    "Soll/Haben-Kennzeichen",
    "WKZ Umsatz",
    "Konto",
    "Gegenkonto (ohne BU-Schluessel)",
    "BU-Schluessel",
    "Belegdatum",
    "Belegfeld 1",
    "Buchungstext",
  ].join(";");

  const lines = rows.map((row) => {
    const absCents = Math.abs(row.amount_cents);
    const isDebit = row.entry_type === "expense" || row.amount_cents < 0;
    const mapping = DATEV_ACCOUNT_MAP[row.category] ?? { account: "4990" };
    const text = [row.category, row.reference, row.status === "open" ? "OFFEN" : ""]
      .filter(Boolean)
      .join(" · ");

    return [
      escapeCsvField(formatEurComma(absCents)),
      escapeCsvField(isDebit ? "S" : "H"),
      escapeCsvField("EUR"),
      escapeCsvField(mapping.account),
      escapeCsvField(CONTRA_ACCOUNT),
      escapeCsvField(mapping.bu ?? ""),
      escapeCsvField(formatDatevDate(row.entry_date)),
      escapeCsvField((row.reference ?? row.id).slice(0, 36)),
      escapeCsvField(text.slice(0, 60)),
    ].join(";");
  });

  return `\uFEFF${[header, ...lines].join("\r\n")}`;
}