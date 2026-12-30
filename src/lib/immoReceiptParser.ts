export type ReceiptConfidence = "low" | "medium" | "high";

export interface ParsedReceiptDraft {
  bookingDate: string | null;
  docRef: string | null;
  entryType: "Einnahme" | "Ausgabe" | null;
  amountEur: number | null;
  category: string | null;
  allocatable: boolean | null;
  note: string | null;
  confidence: ReceiptConfidence;
  source: "text" | "vision" | "none";
}

export interface ParsedJournalSplit {
  entryType: "Einnahme" | "Ausgabe";
  category: string;
  unit: string;
  docRef?: string;
  amountEur: number;
  allocatable: boolean;
  status: "Bezahlt" | "Offen";
  note: string;
  excludeFromMonthlyContribution?: boolean;
}

export interface JournalInsertPayload {
  owner_user_id: string;
  booking_date: string;
  doc_ref: string;
  entry_type: "Einnahme" | "Ausgabe";
  category: string;
  unit: string;
  allocatable: boolean;
  status: "Bezahlt" | "Offen";
  income_eur: number;
  expense_eur: number;
  note: string;
  receipt_path: string | null;
  receipt_name: string | null;
  receipt_mime: string | null;
  receipt_size: number | null;
  receipt_required: boolean;
}

const GERMAN_MONTHS: Record<string, string> = {
  januar: "01",
  jan: "01",
  februar: "02",
  feb: "02",
  maerz: "03",
  märz: "03",
  mrz: "03",
  april: "04",
  apr: "04",
  mai: "05",
  juni: "06",
  jun: "06",
  juli: "07",
  jul: "07",
  august: "08",
  aug: "08",
  september: "09",
  sep: "09",
  sept: "09",
  oktober: "10",
  okt: "10",
  november: "11",
  nov: "11",
  dezember: "12",
  dez: "12",
};

function normalizeWhitespace(input: string): string {
  return input
    .replace(/\r\n/g, "\n")
    .replace(/[|]+/g, " ")
    .replace(/[ \t]+/g, " ");
}

function parseGermanMoney(raw: string): number | null {
  const cleaned = raw
    .replace(/\s*(EUR|€)\s*/gi, "")
    .replace(/\./g, "")
    .replace(",", ".")
    .trim();
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value <= 0 || value > 10_000_000) {
    return null;
  }
  return Math.round(value * 100) / 100;
}

function extractBookingDate(text: string): string | null {
  const monthNames = Object.keys(GERMAN_MONTHS).join("|");
  const namedMatch = text.match(
    new RegExp(
      `\\b(\\d{1,2})\\.\\s*(${monthNames})\\s+(20\\d{2})\\b`,
      "i"
    )
  );
  if (namedMatch) {
    const day = namedMatch[1].padStart(2, "0");
    const month = GERMAN_MONTHS[namedMatch[2].toLowerCase()];
    const year = namedMatch[3];
    if (month) return `${year}-${month}-${day}`;
  }

  const dmyMatch = text.match(/\b(\d{1,2})\.(0[1-9]|1[0-2])\.(20\d{2})\b/);
  if (dmyMatch) {
    const day = dmyMatch[1].padStart(2, "0");
    const month = dmyMatch[2];
    const year = dmyMatch[3];
    return `${year}-${month}-${day}`;
  }

  const isoMatch = text.match(/\b(20\d{2})-(0[1-9]|1[0-2])-([0-2]\d|3[01])\b/);
  if (isoMatch) {
    return isoMatch[0];
  }

  return null;
}

function extractAmountEur(text: string): number | null {
  const normalized = normalizeWhitespace(text);

  const payoutMatch = normalized.match(
    /Auszahlungsbetrag[^\n\r]{0,80}?(\d{1,3}(?:\.\d{3})*,\d{2})\s*(?:EUR|€)?/i
  );
  if (payoutMatch?.[1]) {
    const parsed = parseGermanMoney(payoutMatch[1]);
    if (parsed !== null) return parsed;
  }

  const totalPatterns = [
    /(?:insgesamt|gesamtbetrag|endbetrag|rechnungsbetrag|zahlbetrag|zu\s+zahlen)[^\n\r]{0,80}?(\d{1,3}(?:\.\d{3})*,\d{2})\s*(?:EUR|€)/i,
    /\bGesamt\b[\s\S]{0,120}?\b(\d{1,3}(?:\.\d{3})*,\d{2})\b/i,
  ];

  for (const pattern of totalPatterns) {
    const match = normalized.match(pattern);
    if (match?.[1]) {
      const parsed = parseGermanMoney(match[1]);
      if (parsed !== null) return parsed;
    }
  }

  const eurMatches = [
    ...normalized.matchAll(/(\d{1,3}(?:\.\d{3})*,\d{2})\s*(?:EUR|€)/gi),
  ];
  const eurAmounts = eurMatches
    .map((m) => parseGermanMoney(m[1]))
    .filter((v): v is number => v !== null);

  if (eurAmounts.length > 0) {
    return Math.max(...eurAmounts);
  }

  return null;
}

export function extractDocRefFromText(
  text: string,
  fileName?: string,
  fallbackDate?: string
): string | null {
  const normalized = normalizeWhitespace(text);

  const ksbMatch = normalized.match(/\bKSB\s*(\d{6,20})\b/i);
  const rgMatch = normalized.match(
    /\b(?:Rechnungsnummer|Rechnung(?:s-?Nr\.?)?|RG)\s*[:#-]?\s*(\d{6,20})\b/i
  );

  if (rgMatch && ksbMatch) {
    return `RG ${rgMatch[1]} / KSB ${ksbMatch[1]}`;
  }
  if (ksbMatch) {
    return `KSB ${ksbMatch[1]}`;
  }
  if (rgMatch) {
    return `RG ${rgMatch[1]}`;
  }

  const notarMatch = normalized.match(/\b([A-Z]\s*\d{1,4}\/\d+\/\d+(?:-\d{4})?)\b/);
  if (notarMatch) {
    return notarMatch[1].replace(/\s+/g, " ").trim();
  }

  if (fileName) {
    const fileAbr = fileName.match(
      /(?:Monatsabrechnung|Abrechnung)[-_ ]?(0[1-9]|1[0-2])[-_](2\d)\b/i
    );
    if (fileAbr) {
      return `ABR-20${fileAbr[2]}-${fileAbr[1]}`;
    }
  }

  const monthNames = Object.keys(GERMAN_MONTHS).join("|");
  const titleAbr = normalized.match(
    new RegExp(`\\bAbrechnung\\s+(${monthNames})\\s+(20\\d{2})\\b`, "i")
  );
  if (titleAbr) {
    const m = GERMAN_MONTHS[titleAbr[1].toLowerCase()];
    if (m) return `ABR-${titleAbr[2]}-${m}`;
  }

  if (fallbackDate && /^\d{4}-\d{2}/.test(fallbackDate)) {
    return `ABR-${fallbackDate.slice(0, 7)}`;
  }

  return null;
}

function inferCategory(text: string): string {
  const lower = text.toLowerCase();

  if (
    lower.includes("landesjustizkasse") ||
    lower.includes("grundbuchamt") ||
    lower.includes("grundbuchsache") ||
    lower.includes("gnotkg") ||
    lower.includes("eigentumsumschreibung") ||
    lower.includes("grundschuld")
  ) {
    return "Grundbuchkosten";
  }

  if (lower.includes("notar") || lower.includes("urkunde")) {
    return "Notarkosten";
  }

  if (lower.includes("hausgeld") || lower.includes("weg-abrechnung")) {
    return "Hausgeld";
  }

  if (lower.includes("versicherung") || lower.includes("gebäudeversicherung")) {
    return "Versicherung";
  }

  if (lower.includes("handwerk") || lower.includes("reparatur") || lower.includes("instand")) {
    return "Instandhaltung";
  }

  if (lower.includes("steuerberater") || lower.includes("finanzamt")) {
    return "Steuer / Buchhaltung";
  }

  return "Sonstiges";
}

function inferEntryType(text: string): "Einnahme" | "Ausgabe" {
  const lower = text.toLowerCase();
  if (
    lower.includes("gutschrift") ||
    lower.includes("mietüberweisung") ||
    lower.includes("kaltmiete") ||
    lower.includes("auskehrung")
  ) {
    return "Einnahme";
  }
  return "Ausgabe";
}

export function parseReceiptHeuristics(text: string): ParsedReceiptDraft {
  const cleaned = normalizeWhitespace(text).trim();
  if (!cleaned) {
    return {
      bookingDate: null,
      docRef: null,
      entryType: null,
      amountEur: null,
      category: null,
      allocatable: null,
      note: null,
      confidence: "low",
      source: "none",
    };
  }

  const bookingDate = extractBookingDate(cleaned);
  const amountEur = extractAmountEur(cleaned);
  const docRef = extractDocRefFromText(cleaned, undefined, bookingDate ?? undefined);
  const category = inferCategory(cleaned);
  const entryType = inferEntryType(cleaned);

  const azMatch = cleaned.match(/\bAz\.?\s*([A-Z0-9-]+)\b/i);
  const noteParts = [
    cleaned.toLowerCase().includes("living concepts")
      ? "Living Concepts"
      : cleaned.toLowerCase().includes("landesjustizkasse")
        ? "Landesjustizkasse Chemnitz"
        : null,
    azMatch ? `Az. ${azMatch[1]}` : null,
  ].filter(Boolean);

  const hits = [Boolean(bookingDate), amountEur !== null, Boolean(docRef)].filter(
    Boolean
  ).length;
  const confidence: ReceiptConfidence =
    hits === 3 ? "high" : hits === 2 ? "medium" : "low";

  return {
    bookingDate,
    docRef,
    entryType,
    amountEur,
    category,
    allocatable: false,
    note: noteParts.length > 0 ? noteParts.join(" – ") : null,
    confidence,
    source: "text",
  };
}

function moneyTokens(input: string): number[] {
  return [
    ...input.matchAll(
      /(?<!\d)-?(\d{1,3}(?:\.\d{3})*,\d{2})(?=\s*(?:EUR|€)?(?:\s|$))/g
    ),
  ]
    .map((m) => parseGermanMoney(m[1].replace(/^-/, "")))
    .filter((v): v is number => v !== null);
}

function extractMoneyAfterLabel(text: string, labelPattern: RegExp): number | null {
  const match = text.match(
    new RegExp(
      `${labelPattern.source}[\\s\\S]{0,180}?(-?\\d{1,3}(?:\\.\\d{3})*,\\d{2})\\s*(?:EUR|€)?`,
      "i"
    )
  );
  return match?.[1] ? parseGermanMoney(match[1].replace(/^-/, "")) : null;
}

function extractAmountByKeywords(
  normalized: string,
  keywords: RegExp[]
): number | null {
  const lines = normalized
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!keywords.some((re) => re.test(line))) continue;

    const sameLineNums = moneyTokens(line);
    if (sameLineNums.length > 0) {
      return sameLineNums[sameLineNums.length - 1];
    }

    const windowText = [line, lines[i + 1] ?? "", lines[i + 2] ?? ""].join(" ");
    const nums = moneyTokens(windowText);
    if (nums.length > 0) {
      return nums[nums.length - 1];
    }
  }
  return null;
}

function extractSummaryRowNumbers(
  normalized: string,
  anchor: "Summe" | "Auskehrung"
): number[] {
  const lines = normalized
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  const anchorIdx = lines.findIndex((l) =>
    new RegExp(`\\b${anchor}\\b`, "i").test(l)
  );
  if (anchorIdx === -1) return [];

  const windowSlice = lines.slice(
    Math.max(0, anchorIdx - 1),
    Math.min(lines.length, anchorIdx + 3)
  );
  return moneyTokens(windowSlice.join(" "));
}

export function extractLivingConceptsSplits(
  text: string,
  bookingDate: string,
  fileName?: string
): ParsedJournalSplit[] {
  const normalized = normalizeWhitespace(text);
  const lower = normalized.toLowerCase();

  const isLivingConcepts =
    lower.includes("living concepts") ||
    lower.includes("auskehrung") ||
    lower.includes("verwalterpauschale") ||
    /(?:Monatsabrechnung|Abrechnung)[-_ ]?(0[1-9]|1[0-2])[-_](2\d)\b/i.test(
      fileName ?? ""
    );

  if (!isLivingConcepts) {
    return [];
  }

  const baseRef =
    extractDocRefFromText(normalized, fileName, bookingDate) ??
    `ABR-${bookingDate.slice(0, 7)}`;

  const isLegacyLayout = /ABR-2026-(08|09|10)\b/i.test(baseRef);
  const sumNums = extractSummaryRowNumbers(normalized, "Summe");
  const auskehrungNums = extractSummaryRowNumbers(normalized, "Auskehrung");

  let kaltmiete: number | null = null;
  let nk: number | null = null;
  let keller: number | null = null;
  let strom: number | null = null;
  let internet: number | null = null;

  if (isLegacyLayout) {
    kaltmiete =
      auskehrungNums[0] ??
      extractAmountByKeywords(normalized, [/\bKaltmiete\b/i]) ??
      (sumNums.length >= 2 ? sumNums[0] : null);
    nk =
      auskehrungNums.length >= 3
        ? auskehrungNums[1]
        : extractAmountByKeywords(normalized, [/\bNK-?\s*Vorauszahlung\b/i]) ??
          (sumNums.length >= 2 ? sumNums[1] : null);

    const heinMatch = normalized.match(
      /\b3\s+Hein,\s*Ronny[\s\S]{0,80}?(\d{1,3}(?:\.\d{3})*,\d{2})/i
    );
    if (heinMatch?.[1]) {
      keller = parseGermanMoney(heinMatch[1]);
    }
    if (keller !== null && keller < 5) {
      keller = null;
    }
  } else {
    const auskehrungRent = auskehrungNums[0] ?? null;
    const auskehrungNk = auskehrungNums.length >= 3 ? auskehrungNums[1] : null;
    const auskehrungTotal =
      auskehrungNums.length >= 2
        ? auskehrungNums[auskehrungNums.length - 1]
        : null;

    kaltmiete =
      auskehrungRent ??
      extractAmountByKeywords(normalized, [/\bKaltmiete\b/i]) ??
      (sumNums.length >= 2 ? sumNums[0] : null);

    nk =
      auskehrungNk ??
      extractAmountByKeywords(normalized, [/\bNK-?\s*Vorauszahlung\b/i]) ??
      (sumNums.length >= 2 ? sumNums[1] : null);

    if (/\bKeller\b/i.test(normalized) && /\bLutze\b/i.test(normalized)) {
      keller = extractAmountByKeywords(normalized, [/\bLutze\b/i, /\bKeller\b/i]);
    } else if (
      auskehrungTotal !== null &&
      kaltmiete !== null &&
      nk !== null &&
      auskehrungTotal > kaltmiete + nk + 0.05
    ) {
      const diff = Math.round((auskehrungTotal - (kaltmiete + nk)) * 100) / 100;
      if (diff > 0 && diff < 300) {
        keller = diff;
      }
    }

    if (sumNums.length >= 5) {
      const candidates = sumNums.slice(2, -1).filter((v) => v > 0);
      if (candidates.length >= 2) {
        strom = candidates[0];
        internet = candidates[1];
      }
    }
  }

  const verw =
    extractMoneyAfterLabel(normalized, /Verwalterpauschale/) ??
    extractAmountByKeywords(normalized, [/Verwalterpauschale/i]);
  const weg =
    extractMoneyAfterLabel(normalized, /Hausgeld\s+WEG/) ??
    extractAmountByKeywords(normalized, [/Hausgeld\s+WEG/i]);
  const puffer =
    extractMoneyAfterLabel(normalized, /Puffer\s+für\s+Kleinstausgaben/) ??
    extractAmountByKeywords(normalized, [/Puffer\s+für\s+Kleinstausgaben/i]);

  const splits: ParsedJournalSplit[] = [];

  if (kaltmiete !== null) {
    splits.push({
      entryType: "Einnahme",
      category: "Kaltmiete / WG",
      unit: "WE 14 Gesamt",
      docRef: `${baseRef}-MIETE`,
      amountEur: kaltmiete,
      allocatable: false,
      status: "Bezahlt",
      note: `Living Concepts (${bookingDate}) – Kaltmiete`,
    });
  }

  if (keller !== null) {
    splits.push({
      entryType: "Einnahme",
      category: "Kaltmiete / WG",
      unit: "Kellerabteil",
      docRef: `${baseRef}-KELLER`,
      amountEur: keller,
      allocatable: false,
      status: "Bezahlt",
      note: `Living Concepts (${bookingDate}) – Kellerabteil`,
    });
  }

  if (nk !== null) {
    splits.push({
      entryType: "Einnahme",
      category: "Nebenkostenvorauszahlung",
      unit: "WE 14 Gesamt",
      docRef: `${baseRef}-NK`,
      amountEur: nk,
      allocatable: true,
      status: "Bezahlt",
      note: `Living Concepts (${bookingDate}) – NK-Vorauszahlung`,
    });
  }

  if (verw !== null) {
    splits.push({
      entryType: "Ausgabe",
      category: "Steuer / Buchhaltung",
      unit: "WE 14 Gesamt",
      docRef: `${baseRef}-VERW`,
      amountEur: verw,
      allocatable: false,
      status: "Bezahlt",
      note: `Living Concepts (${bookingDate}) – Verwalterpauschale`,
    });
  }

  if (weg !== null) {
    splits.push({
      entryType: "Ausgabe",
      category: "Hausgeld",
      unit: "WE 14 Gesamt",
      docRef: `${baseRef}-WEG`,
      amountEur: weg,
      allocatable: true,
      status: "Bezahlt",
      note: `Living Concepts (${bookingDate}) – Hausgeld WEG`,
    });
  }

  if (puffer !== null) {
    splits.push({
      entryType: "Ausgabe",
      category: "Puffer / Rücklage",
      unit: "WE 14 Gesamt",
      docRef: `${baseRef}-PUFFER`,
      amountEur: puffer,
      allocatable: false,
      status: "Bezahlt",
      note: `Living Concepts (${bookingDate}) – [puffer] Puffer für Kleinstausgaben`,
      excludeFromMonthlyContribution: true,
    });
  }

  if (internet !== null) {
    splits.push({
      entryType: "Einnahme",
      category: "Nebenkostenvorauszahlung",
      unit: "WE 14 Gesamt",
      docRef: `${baseRef}-INTERNET`,
      amountEur: internet,
      allocatable: true,
      status: "Bezahlt",
      note: `Living Concepts (${bookingDate}) – Abschlag Internet (optional)`,
      excludeFromMonthlyContribution: true,
    });
  }

  if (strom !== null) {
    splits.push({
      entryType: "Einnahme",
      category: "Nebenkostenvorauszahlung",
      unit: "WE 14 Gesamt",
      docRef: `${baseRef}-STROM`,
      amountEur: strom,
      allocatable: true,
      status: "Bezahlt",
      note: `Living Concepts (${bookingDate}) – Abschlag Strom (optional)`,
      excludeFromMonthlyContribution: true,
    });
  }

  return splits;
}

export function buildSplitInsertPayloads(params: {
  ownerUserId: string;
  bookingDate: string;
  splits: ParsedJournalSplit[];
  receipt?: {
    path?: string | null;
    name?: string | null;
    mime?: string | null;
    size?: number | null;
  };
}): JournalInsertPayload[] {
  return params.splits.map((split, idx) => {
    const isIncome = split.entryType === "Einnahme";
    const amount = Math.round(Math.max(0, split.amountEur) * 100) / 100;
    const hasPufferTag = /\[puffer\]/i.test(split.note);
    const note =
      split.excludeFromMonthlyContribution && !hasPufferTag
        ? `${split.note} [puffer]`
        : split.note;

    return {
      owner_user_id: params.ownerUserId,
      booking_date: params.bookingDate,
      doc_ref: split.docRef ?? `ABR-${params.bookingDate.slice(0, 7)}-${idx + 1}`,
      entry_type: split.entryType,
      category: split.category,
      unit: split.unit || "WE 14 Gesamt",
      allocatable: Boolean(split.allocatable),
      status: split.status,
      income_eur: isIncome ? amount : 0,
      expense_eur: isIncome ? 0 : amount,
      note,
      receipt_path: params.receipt?.path ?? null,
      receipt_name: params.receipt?.name ?? null,
      receipt_mime: params.receipt?.mime ?? null,
      receipt_size: params.receipt?.size ?? null,
      receipt_required: !isIncome,
    };
  });
}

export async function extractReceiptDraftWithVision(params: {
  fileBuffer: Buffer;
  mimeType: string;
  fileName: string;
}): Promise<{ draft: ParsedReceiptDraft; splits: ParsedJournalSplit[] } | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const prompt = [
    "Analysiere diesen Immobilien-Beleg / diese Monatsabrechnung (WE 14 / Living Concepts) und gib NUR valides JSON zurück.",
    'Format: {"draft":{"bookingDate":"YYYY-MM-DD|null","docRef":"string|null","entryType":"Einnahme|Ausgabe|null","amountEur":number|null,"category":"string|null","allocatable":boolean|null,"note":"string|null","confidence":"low|medium|high"},"splits":[{"entryType":"Einnahme|Ausgabe","category":"string","unit":"string","docRef":"string","amountEur":number,"allocatable":boolean,"status":"Bezahlt|Offen","note":"string","excludeFromMonthlyContribution":boolean}]}',
    `Dateiname: ${params.fileName}`,
  ].join("\n");

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType: params.mimeType,
                  data: params.fileBuffer.toString("base64"),
                },
              },
            ],
          },
        ],
        generationConfig: { responseMimeType: "application/json" },
      }),
    }
  );

  if (!res.ok) return null;

  const payload = (await res.json().catch(() => null)) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  } | null;
  const rawJson = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawJson) return null;

  try {
    const parsed = JSON.parse(rawJson) as {
      draft?: Partial<ParsedReceiptDraft> | null;
      splits?: ParsedJournalSplit[] | null;
    };

    const draft: ParsedReceiptDraft = {
      bookingDate: parsed.draft?.bookingDate ?? null,
      docRef:
        parsed.draft?.docRef ??
        extractDocRefFromText("", params.fileName, parsed.draft?.bookingDate ?? undefined),
      entryType: parsed.draft?.entryType ?? null,
      amountEur:
        typeof parsed.draft?.amountEur === "number" && Number.isFinite(parsed.draft.amountEur)
          ? parsed.draft.amountEur
          : null,
      category: parsed.draft?.category ?? null,
      allocatable: parsed.draft?.allocatable ?? null,
      note: parsed.draft?.note ?? null,
      confidence: parsed.draft?.confidence ?? "medium",
      source: "vision",
    };

    const splits = Array.isArray(parsed.splits)
      ? parsed.splits.filter(
          (s) =>
            s &&
            (s.entryType === "Einnahme" || s.entryType === "Ausgabe") &&
            typeof s.amountEur === "number" &&
            Number.isFinite(s.amountEur)
        )
      : [];

    return { draft, splits };
  } catch {
    return null;
  }
}