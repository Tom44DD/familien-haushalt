export type ImmoExportProfile = "tax_advisor" | "utility_settlement";

export interface ImmoJournalRow {
  id: string;
  entry_date: string;
  reference: string | null;
  category: string;
  entry_type: "income" | "expense";
  allocatable: boolean;
  retained_by_management?: boolean;
  status: "paid" | "open";
  amount_cents: number;
  notes: string | null;
  receipt_name: string | null;
  receipt_required?: boolean;
  receipt_missing?: boolean;
}

export interface ImmoExportOptions {
  profile?: ImmoExportProfile;
  includeRetained?: boolean;
  retainedOnly?: boolean;
}

function escapeCsvField(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[;"\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function formatEuroFromCents(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

function formatGermanDate(iso: string): string {
  const m = iso.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  return `${m[3]}.${m[2]}.${m[1]}`;
}

function formatDatevDate(iso: string): string {
  const m = iso.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  return `${m[3]}${m[2]}`;
}

function resolveReceiptRequired(row: ImmoJournalRow): boolean {
  if (typeof row.receipt_required === "boolean") return row.receipt_required;
  if (row.entry_type === "expense") return true;
  return /capex|renov|sanier|anschaff|notar|grundbuch|makler|grunderwerb/i.test(
    row.category
  );
}

function resolveReceiptMissing(row: ImmoJournalRow): boolean {
  const hasReceipt = Boolean(row.receipt_name && row.receipt_name.trim());
  if (typeof row.receipt_missing === "boolean") {
    return row.receipt_missing && !hasReceipt;
  }
  return resolveReceiptRequired(row) && !hasReceipt;
}

function resolveRowsForProfile(
  rows: ImmoJournalRow[],
  options: ImmoExportOptions
): ImmoJournalRow[] {
  const profile: ImmoExportProfile = options.profile ?? "tax_advisor";

  const scopedByRetention = rows.filter((row) => {
    const retained = Boolean(row.retained_by_management);
    if (options.retainedOnly) return retained;
    if (profile === "tax_advisor" && !options.includeRetained) return !retained;
    return true;
  });

  if (profile === "utility_settlement") {
    return scopedByRetention.filter((row) => Boolean(row.allocatable));
  }
  return scopedByRetention;
}

function mapAccount(row: ImmoJournalRow): { account: string; contraAccount: string } {
  const cat = row.category.toLowerCase();
  if (row.retained_by_management) {
    return { account: "1590", contraAccount: "1370" };
  }
  if (row.entry_type === "income") {
    if (cat.includes("neben") || cat.includes("nk") || cat.includes("umlage")) {
      return { account: "4125", contraAccount: "1200" };
    }
    return { account: "4120", contraAccount: "1200" };
  }
  if (cat.includes("zins") || cat.includes("darlehen")) {
    return { account: "2150", contraAccount: "1200" };
  }
  if (cat.includes("verwalt") || cat.includes("weg")) {
    return { account: "6300", contraAccount: "1200" };
  }
  if (cat.includes("strom") || cat.includes("gas") || cat.includes("heiz")) {
    return { account: "6310", contraAccount: "1200" };
  }
  if (cat.includes("renov") || cat.includes("capex") || cat.includes("instand")) {
    return { account: "4855", contraAccount: "1200" };
  }
  return { account: "6800", contraAccount: "1200" };
}

export function buildImmoCsv(
  rows: ImmoJournalRow[],
  options: ImmoExportOptions = {}
): string {
  const profile: ImmoExportProfile = options.profile ?? "tax_advisor";
  const scopedRows = resolveRowsForProfile(rows, options);

  const headers = [
    "Exportprofil",
    "Datum",
    "Belegnr",
    "Typ",
    "Kategorie",
    "Umlagefaehig",
    "Einbehalten_Verwaltung",
    "Status",
    "Belegpflicht",
    "Beleg_fehlt",
    "Betrag_EUR",
    "Belegdatei",
    "Notiz",
  ];

  const lines = scopedRows.map((row) => {
    const required = resolveReceiptRequired(row);
    const missing = resolveReceiptMissing(row);
    return [
      escapeCsvField(profile),
      escapeCsvField(formatGermanDate(row.entry_date)),
      escapeCsvField(row.reference ?? ""),
      escapeCsvField(row.entry_type === "income" ? "Einnahme" : "Ausgabe"),
      escapeCsvField(row.category),
      escapeCsvField(row.allocatable ? "Ja" : "Nein"),
      escapeCsvField(row.retained_by_management ? "Ja" : "Nein"),
      escapeCsvField(row.status === "paid" ? "Bezahlt" : "Offen"),
      escapeCsvField(required ? "Ja" : "Nein"),
      escapeCsvField(missing ? "Ja" : "Nein"),
      escapeCsvField(formatEuroFromCents(row.amount_cents)),
      escapeCsvField(row.receipt_name ?? ""),
      escapeCsvField(row.notes ?? ""),
    ].join(";");
  });

  return `\uFEFF${[headers.join(";"), ...lines].join("\r\n")}`;
}

export function buildImmoDatevCsv(
  rows: ImmoJournalRow[],
  options: ImmoExportOptions = {}
): string {
  const profile: ImmoExportProfile = options.profile ?? "tax_advisor";
  const scopedRows = resolveRowsForProfile(rows, options);

  const headers = [
    "Umsatz (ohne Soll/Haben-Kz)",
    "Soll/Haben-Kennzeichen",
    "WKZ Umsatz",
    "Konto",
    "Gegenkonto (ohne BU-Schluessel)",
    "Belegdatum",
    "Belegfeld 1",
    "Buchungstext",
    "Einbehalten_Verwaltung",
    "Belegpflicht",
    "Belegstatus",
    "Belegdatei",
    "Exportprofil",
  ];

  const lines = scopedRows.map((row) => {
    const { account, contraAccount } = mapAccount(row);
    const required = resolveReceiptRequired(row);
    const missing = resolveReceiptMissing(row);
    const receiptStatus = missing
      ? "FEHLT"
      : row.receipt_name
        ? "VORHANDEN"
        : "NICHT_ERFORDERLICH";
    const text = [
      row.category,
      row.retained_by_management ? "EINBEHALT_VERWALTUNG" : null,
      row.status === "open" ? "OFFEN" : null,
      row.notes?.trim() || null,
    ]
      .filter(Boolean)
      .join(" | ");

    return [
      escapeCsvField(formatEuroFromCents(row.amount_cents)),
      escapeCsvField(row.entry_type === "income" ? "H" : "S"),
      escapeCsvField("EUR"),
      escapeCsvField(account),
      escapeCsvField(contraAccount),
      escapeCsvField(formatDatevDate(row.entry_date)),
      escapeCsvField((row.reference ?? "").slice(0, 36)),
      escapeCsvField(text.slice(0, 60)),
      escapeCsvField(row.retained_by_management ? "1" : "0"),
      escapeCsvField(required ? "1" : "0"),
      escapeCsvField(receiptStatus),
      escapeCsvField(row.receipt_name ?? ""),
      escapeCsvField(profile),
    ].join(";");
  });

  return `\uFEFF${[headers.join(";"), ...lines].join("\r\n")}`;
}