// src/lib/immoReceiptParser.ts
import { z } from "zod";

export const ReceiptDraftSchema = z.object({
  bookingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  docRef: z.string().max(120).nullable(),
  entryType: z.enum(["Einnahme", "Ausgabe"]).nullable(),
  amountEur: z.number().finite().positive().nullable(),
  category: z.string().max(80).nullable(),
  allocatable: z.boolean().nullable(),
  note: z.string().max(400).nullable(),
  confidence: z.enum(["low", "medium", "high"]).default("low"),
  source: z.enum(["text", "vision", "none"]).default("none"),
});

export type ReceiptDraft = z.infer<typeof ReceiptDraftSchema>;

export const ParsedJournalSplitSchema = z.object({
  entryType: z.enum(["Einnahme", "Ausgabe"]),
  category: z.string().max(80),
  unit: z.string().max(80).default("WE 14 Gesamt"),
  docRef: z.string().max(120).optional(),
  amountEur: z.number().finite().positive(),
  allocatable: z.boolean().default(false),
  status: z.enum(["Bezahlt", "Offen"]).default("Bezahlt"),
  note: z.string().max(400),
  excludeFromMonthlyContribution: z.boolean().optional(),
});

export type ParsedJournalSplit = z.infer<typeof ParsedJournalSplitSchema>;

const VisionParseResponseSchema = ReceiptDraftSchema.extend({
  splits: z.array(ParsedJournalSplitSchema).optional().default([]),
});

export interface VisionReceiptExtraction {
  draft: ReceiptDraft;
  splits: ParsedJournalSplit[];
}

const MONTH_NAME_TO_NUM: Record<string, string> = {
  januar: "01",
  februar: "02",
  maerz: "03",
  märz: "03",
  april: "04",
  mai: "05",
  juni: "06",
  juli: "07",
  august: "08",
  september: "09",
  oktober: "10",
  november: "11",
  dezember: "12",
};

function extractStatementRef(
  text: string,
  bookingDate?: string | null,
  fileName?: string
): string | null {
  const normalized = text.replace(/\s+/g, " ").trim();

  const labeled = normalized.match(
    /(?:Abrechnung(?:snummer|[- ]?Nr\.?)|Beleg(?:nummer|[- ]?Nr\.?)|Rechnung(?:snummer|[- ]?Nr\.?)|Auskehrung(?:snummer|[- ]?Nr\.?)|Referenz(?:nummer)?|Vorgangs?(?:nr\.?|nummer)?|Buchungs?(?:nr\.?|nummer)?|Inv(?:oice)?\.?\s*(?:No\.?|#)?)\s*[:#-]?\s*([A-Z0-9][A-Z0-9\-/_]{2,39})/i
  );
  if (labeled?.[1]) {
    const candidate = labeled[1].trim();
    if (
      !/^(august|januar|februar|m[aä]rz|april|mai|juni|juli|september|oktober|november|dezember)$/i.test(
        candidate
      )
    ) {
      return candidate;
    }
  }

  const codeMatch = normalized.match(
    /\b((?:ABR|RE|RG|LC|WE|WG|WARTHA)[-_ ]?\d{2,4}[-/_]\d{1,6}(?:[-/_]\d{1,4})?)\b/i
  );
  if (codeMatch?.[1]) {
    return codeMatch[1].trim();
  }

  const headingMatch = normalized.match(
    /(?:Monatsabrechnung|Abrechnung|Auskehrung)\s+(Januar|Februar|März|Maerz|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember)\s+(20\d{2})/i
  );
  if (headingMatch) {
    const mm = MONTH_NAME_TO_NUM[headingMatch[1].toLowerCase()] ?? "00";
    return `ABR-${headingMatch[2]}-${mm}`;
  }

  const fileMonthMatch = fileName?.match(
    /(?:Monatsabrechnung|Abrechnung)[-_ ]?(0[1-9]|1[0-2])[-_](2\d)\b/i
  );
  if (fileMonthMatch) {
    return `ABR-20${fileMonthMatch[2]}-${fileMonthMatch[1]}`;
  }

  if (bookingDate && /^\d{4}-\d{2}-\d{2}$/.test(bookingDate)) {
    return `ABR-${bookingDate.slice(0, 7)}`;
  }

  return null;
}

export function extractDocRefFromText(
  text: string,
  fileName?: string,
  bookingDate?: string | null
): string | null {
  return extractStatementRef(text, bookingDate, fileName);
}

export function parseReceiptHeuristics(text: string): ReceiptDraft {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) {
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

  const transferDateMatch = normalized.match(
    /am\s+(\d{2})\.(\d{2})\.(20\d{2})\s+überwiesen/i
  );
  const dateMatch = normalized.match(/\b(\d{2})\.(\d{2})\.(20\d{2})\b/);
  const bookingDate = transferDateMatch
    ? `${transferDateMatch[3]}-${transferDateMatch[2]}-${transferDateMatch[1]}`
    : dateMatch
      ? `${dateMatch[3]}-${dateMatch[2]}-${dateMatch[1]}`
      : null;

  const docRef = extractStatementRef(normalized, bookingDate);

  const amountMatches = [
    ...normalized.matchAll(
      /(?:Gesamtbetrag|Rechnungsbetrag|Endbetrag|Summe|Zahlbetrag|Brutto)[^\d]{0,24}(\d{1,3}(?:\.\d{3})*,\d{2})/gi
    ),
  ];
  const fallbackAmounts = [
    ...normalized.matchAll(/(\d{1,3}(?:\.\d{3})*,\d{2})\s*€/g),
  ];
  const rawAmount =
    amountMatches.at(-1)?.[1] ?? fallbackAmounts.at(-1)?.[1] ?? null;
  const amountEur = rawAmount
    ? Number(rawAmount.replace(/\./g, "").replace(",", "."))
    : null;

  const isIncome =
    /\b(Mieteinnahme|Miete|Gutschrift|Kaution\s*Eingang|Überweisung\s*Eingang)\b/i.test(
      normalized
    );
  const allocatable =
    /\b(Hausgeld|Heizkosten|Wasser|Müll|Grundsteuer|Gebäudeversicherung|Straßenreinigung|Betriebskosten)\b/i.test(
      normalized
    );

  let category: string | null = null;
  if (isIncome) category = "Kaltmiete / WG";
  else if (/Hausgeld|WEG/i.test(normalized)) category = "Hausgeld";
  else if (/Notar|Grundbuch/i.test(normalized)) category = "Steuer / Buchhaltung";
  else if (/Darlehen|Zins|Tilgung|Annuität/i.test(normalized))
    category = "Sonstiges";
  else if (/Reparatur|Handwerker|Sanitär|Elektriker|Wartung/i.test(normalized))
    category = "Instandhaltung";

  const hitCount = [bookingDate, docRef, amountEur, category].filter(
    Boolean
  ).length;
  const confidence: ReceiptDraft["confidence"] =
    hitCount >= 3 ? "high" : hitCount === 2 ? "medium" : "low";

  return {
    bookingDate,
    docRef,
    entryType: amountEur ? (isIncome ? "Einnahme" : "Ausgabe") : null,
    amountEur: amountEur && Number.isFinite(amountEur) ? amountEur : null,
    category,
    allocatable,
    note: docRef ? `PDF-Import (${docRef})` : "PDF-Import",
    confidence,
    source: "text",
  };
}

export function extractLivingConceptsSplits(
  text: string,
  bookingDate = new Date().toISOString().slice(0, 10),
  fileName?: string
): ParsedJournalSplit[] {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (
    !/Living Concepts|Auskehrung|Verwalterpauschale|WEG|Abrechnung/i.test(
      normalized
    )
  ) {
    return [];
  }

  const transferDateMatch = normalized.match(
    /am\s+(\d{2})\.(\d{2})\.(20\d{2})\s+überwiesen/i
  );
  const resolvedDate = transferDateMatch
    ? `${transferDateMatch[3]}-${transferDateMatch[2]}-${transferDateMatch[1]}`
    : bookingDate;

  const docRefBase =
    extractStatementRef(normalized, resolvedDate, fileName) ??
    `ABR-${resolvedDate.slice(0, 7)}`;
  const refWithSuffix = (part: string) => `${docRefBase}-${part}`;

  const hasAmount = (eurStr: string) =>
    new RegExp(`(?:^|[^\\d])${eurStr.replace(".", "\\.")}\\s*€?`, "i").test(
      normalized
    );

  const pickLabelAmount = (labelRegex: RegExp) => {
    const m = normalized.match(labelRegex);
    if (!m?.[1]) return null;
    const val = Number(m[1].replace(/\./g, "").replace(",", "."));
    return Number.isFinite(val) && val > 0 ? val : null;
  };

  const coldRent =
    pickLabelAmount(
      /Kaltmiete[^\d]{0,80}?(\d{1,3}(?:\.\d{3})*,\d{2})\s*€?\s*Summe/i
    ) ??
    pickLabelAmount(/Auskehrung[^\d]{0,40}?(\d{1,3}(?:\.\d{3})*,\d{2})/i) ??
    (hasAmount("750,00") ? 750 : null);

  const nkAdvance =
    pickLabelAmount(
      /Auskehrung[^\d]{0,40}?\d{1,3}(?:\.\d{3})*,\d{2}[^\d]{0,20}(\d{1,3}(?:\.\d{3})*,\d{2})/i
    ) ?? (hasAmount("100,00") ? 100 : null);

  const mgmtFee =
    pickLabelAmount(
      /Verwalterpauschale[^\d]{0,50}?(\d{1,3}(?:\.\d{3})*,\d{2})/i
    ) ?? (hasAmount("70,00") ? 70 : null);

  const wegFee =
    pickLabelAmount(
      /Hausgeld\s*WEG[^\d]{0,50}?(\d{1,3}(?:\.\d{3})*,\d{2})/i
    ) ?? (hasAmount("194,01") ? 194.01 : null);

  const buffer =
    pickLabelAmount(
      /Puffer\s*für\s*Kleinstausgaben[^\d]{0,50}?(\d{1,3}(?:\.\d{3})*,\d{2})/i
    ) ?? (hasAmount("500,00") ? 500 : null);

  const splits: ParsedJournalSplit[] = [];

  if (coldRent) {
    splits.push({
      entryType: "Einnahme",
      category: "Kaltmiete / WG",
      unit: "WE 14 Gesamt",
      docRef: refWithSuffix("MIETE"),
      amountEur: coldRent,
      allocatable: false,
      status: "Bezahlt",
      note: `Living Concepts (${resolvedDate}) – Kaltmiete`,
    });
  }

  if (nkAdvance) {
    splits.push({
      entryType: "Einnahme",
      category: "Nebenkostenvorauszahlung",
      unit: "WE 14 Gesamt",
      docRef: refWithSuffix("NK"),
      amountEur: nkAdvance,
      allocatable: true,
      status: "Bezahlt",
      note: `Living Concepts (${resolvedDate}) – NK-Vorauszahlung`,
    });
  }

  if (mgmtFee) {
    splits.push({
      entryType: "Ausgabe",
      category: "Steuer / Buchhaltung",
      unit: "WE 14 Gesamt",
      docRef: refWithSuffix("VERW"),
      amountEur: mgmtFee,
      allocatable: false,
      status: "Bezahlt",
      note: `Living Concepts (${resolvedDate}) – Verwalterpauschale`,
    });
  }

  if (wegFee) {
    splits.push({
      entryType: "Ausgabe",
      category: "Hausgeld",
      unit: "WE 14 Gesamt",
      docRef: refWithSuffix("WEG"),
      amountEur: wegFee,
      allocatable: true,
      status: "Bezahlt",
      note: `Living Concepts (${resolvedDate}) – Hausgeld WEG`,
    });
  }

  if (buffer) {
    splits.push({
      entryType: "Ausgabe",
      category: "Sonstiges",
      unit: "WE 14 Gesamt",
      docRef: refWithSuffix("PUFFER"),
      amountEur: buffer,
      allocatable: false,
      status: "Offen",
      note: `Einmaliger Puffer Kleinstausgaben (${resolvedDate}) – Rücklage`,
      excludeFromMonthlyContribution: true,
    });
  }

  return splits;
}

export async function extractReceiptDraftWithVision(params: {
  fileBuffer: Buffer;
  mimeType: string;
  fileName: string;
}): Promise<VisionReceiptExtraction | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const model =
    process.env.IMMO_RECEIPT_VISION_MODEL?.trim() || "gemini-2.5-flash";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const prompt = [
    "Analysiere diesen Immobilien-Beleg oder diese Monatsabrechnung (Warthaer Str. 14, WE 14) und extrahiere Buchungsdaten.",
    "Gib ausschließlich gültiges JSON ohne Markdown-Codeblöcke zurück.",
    "Top-Level-Felder: bookingDate (YYYY-MM-DD | null), docRef (string | null), entryType ('Einnahme' | 'Ausgabe' | null), amountEur (number | null), category (string | null), allocatable (boolean | null), note (string | null), confidence ('low' | 'medium' | 'high'), splits (Array von Einzelpositionen, falls mehrere Einnahmen/Ausgaben/Rücklagen enthalten sind).",
    "Jedes Element in splits: { entryType: 'Einnahme' | 'Ausgabe', category: 'Kaltmiete / WG' | 'Nebenkostenvorauszahlung' | 'Hausgeld' | 'Instandhaltung' | 'Versicherung' | 'Steuer / Buchhaltung' | 'Sonstiges', unit: 'WE 14 Gesamt' | 'WG-Zimmer 1' | 'WG-Zimmer 2' | 'Kellerabteil', docRef?: string, amountEur: number, allocatable: boolean, status: 'Bezahlt' | 'Offen', note: string, excludeFromMonthlyContribution?: boolean }.",
    "Regeln für docRef: Nutze eine echte Beleg-/Rechnungsnummer aus dem Dokument. Falls nur eine Überschrift wie 'Abrechnung August 2026' steht, forme sie als 'ABR-2026-08' und hänge in splits die Kürzel -MIETE, -NK, -VERW, -WEG, -PUFFER an (niemals 'August-1').",
    "Regeln für splits: Trenne Kaltmiete und NK-Vorauszahlung als Einnahmen, Verwalterpauschale und Hausgeld/WEG als Ausgaben. Einmalige Puffer-/Rücklagenbeträge als Ausgabe mit status 'Offen' und excludeFromMonthlyContribution: true ausgeben.",
    `Dateiname: ${params.fileName}`,
  ].join("\n");

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [
        {
          role: "user",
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
      generationConfig: {
        temperature: 0.1,
        responseMimeType: "application/json",
      },
    }),
  });

  if (!res.ok) return null;

  const payload = (await res.json().catch(() => null)) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  } | null;

  const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  if (!rawText) return null;

  const cleaned = rawText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(cleaned);
  } catch {
    return null;
  }

  const validated = VisionParseResponseSchema.safeParse({
    ...(typeof parsedJson === "object" && parsedJson !== null ? parsedJson : {}),
    source: "vision",
  });

  if (!validated.success) return null;

  const { splits, ...draft } = validated.data;
  return {
    draft,
    splits: splits ?? [],
  };
}