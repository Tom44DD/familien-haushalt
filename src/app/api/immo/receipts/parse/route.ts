import { NextRequest, NextResponse } from "next/server";
import { inflateRawSync, inflateSync } from "node:zlib";
import { getVerifiedImmoSession } from "@/lib/immoAuth";
import { ALLOWED_RECEIPT_MIME, MAX_RECEIPT_BYTES } from "@/lib/immoReceipt";
import {
  extractLivingConceptsSplits,
  type ParsedJournalSplit,
} from "@/lib/immoReceiptParser";

export const runtime = "nodejs";

interface ParseDraft {
  bookingDate: string | null;
  docRef: string | null;
  entryType: "Einnahme" | "Ausgabe" | null;
  amountEur: number | null;
  category: string | null;
  allocatable: boolean | null;
  note: string | null;
  confidence: "low" | "medium" | "high";
  source: "text" | "none";
}

function parseGermanAmount(raw: string): number {
  const n = Number(
    raw
      .replace(/\s*(EUR|€)\s*/gi, "")
      .replace(/\./g, "")
      .replace(",", ".")
      .trim()
  );
  return Number.isFinite(n) ? Math.abs(n) : 0;
}

function decodePdfLiteralString(raw: string): string {
  return raw
    .replace(/\\([\\()])/g, "$1")
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, "\t")
    .replace(/\\([0-7]{1,3})/g, (_, oct: string) =>
      String.fromCharCode(parseInt(oct, 8))
    );
}

function decodeHexString(hex: string): string {
  const clean = hex.replace(/[^0-9a-fA-F]/g, "");
  if (clean.length < 2) return "";
  let out = "";
  for (let i = 0; i + 1 < clean.length; i += 2) {
    const code = parseInt(clean.slice(i, i + 2), 16);
    if (code >= 32 && code <= 126) {
      out += String.fromCharCode(code);
    }
  }
  return out;
}

function extractTextFromDecodedStream(decoded: string): string {
  const chunks: string[] = [];

  for (const op of decoded.matchAll(/\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*T[jJ]/g)) {
    chunks.push(decodePdfLiteralString(op[1]));
  }

  for (const arr of decoded.matchAll(/\[([\s\S]*?)\]\s*TJ/g)) {
    const parts: string[] = [];
    for (const tok of arr[1].matchAll(
      /\(([^()\\]*(?:\\.[^()\\]*)*)\)|<([0-9a-fA-F\s]+)>/g
    )) {
      if (tok[1] !== undefined) {
        parts.push(decodePdfLiteralString(tok[1]));
      } else if (tok[2] !== undefined) {
        parts.push(decodeHexString(tok[2]));
      }
    }
    if (parts.length > 0) chunks.push(parts.join(""));
  }

  for (const hexOp of decoded.matchAll(/<([0-9a-fA-F\s]+)>\s*T[jJ]/g)) {
    const text = decodeHexString(hexOp[1]);
    if (text) chunks.push(text);
  }

  return chunks.join(" ");
}

function extractPdfTextLocal(buffer: Buffer): string {
  const latin = buffer.toString("latin1");
  const chunks: string[] = [];
  const streamRegex = /stream[\r\n]+([\s\S]*?)[\r\n]*endstream/g;
  let match: RegExpExecArray | null;

  while ((match = streamRegex.exec(latin)) !== null) {
    const rawBody = match[1];
    const candidates: Buffer[] = [
      Buffer.from(rawBody, "latin1"),
      Buffer.from(rawBody.replace(/\r?\n$/, ""), "latin1"),
    ];

    const dict = latin.slice(Math.max(0, match.index - 400), match.index);
    const isFlate = /\/FlateDecode\b/.test(dict);

    let decoded = "";
    if (isFlate) {
      for (const candidate of candidates) {
        try {
          decoded = inflateSync(candidate).toString("latin1");
          break;
        } catch {
          try {
            decoded = inflateRawSync(candidate).toString("latin1");
            break;
          } catch {
            // nächster Kandidat
          }
        }
      }
    } else {
      decoded = rawBody;
    }

    if (!decoded) continue;
    const text = extractTextFromDecodedStream(decoded).trim();
    if (text) chunks.push(text);
  }

  return chunks
    .join("\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function extractPdfTextWithLibrary(buffer: Buffer): Promise<string> {
  try {
    const mod = await import("pdf-parse");
    const pdfParse = (mod as unknown as { default?: (b: Buffer) => Promise<{ text?: string }> })
      .default ?? (mod as unknown as (b: Buffer) => Promise<{ text?: string }>);
    const res = await pdfParse(buffer);
    return typeof res?.text === "string" ? res.text.trim() : "";
  } catch {
    return "";
  }
}

function isReadableText(text: string): boolean {
  if (!text.trim()) return false;
  const lower = text.toLowerCase();
  if (
    lower.includes("abrechnung") ||
    lower.includes("auskehrung") ||
    lower.includes("living concepts") ||
    lower.includes("hausgeld") ||
    lower.includes("kaltmiete") ||
    lower.includes("verwalterpauschale")
  ) {
    return true;
  }
  const readableChars = (text.match(/[A-Za-zÄÖÜäöüß0-9€.,\s-]/g) ?? []).length;
  const ratio = readableChars / text.length;
  const hasWords = /[a-zA-ZäöüÄÖÜ]{4,}/.test(text);
  return ratio > 0.85 && hasWords;
}

function normalizeExtractedText(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/\u00a0/g, " ")
    .replace(/[‐‑‒–—−]/g, "-")
    .replace(/\s*€\s*/g, " € ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function detectBookingDateAndRef(
  text: string | null | undefined,
  fileName: string
): {
  bookingDate: string | null;
  docRef: string | null;
} {
  const safeText = typeof text === "string" ? text : "";

  const transferMatch = safeText.match(/am\s+(\d{2})\.(\d{2})\.(\d{4})/i);
  let bookingDate: string | null = null;
  if (transferMatch) {
    bookingDate = `${transferMatch[3]}-${transferMatch[2]}-${transferMatch[1]}`;
  }

  const fileAbr = fileName.match(
    /(?:Monatsabrechnung|Abrechnung)[-_ ]?(0[1-9]|1[0-2])[-_](2\d)\b/i
  );
  const textAbr = safeText.match(
    /Abrechnung\s+(Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember)\s+(20\d{2})/i
  );

  const monthMap: Record<string, string> = {
    januar: "01",
    februar: "02",
    "märz": "03",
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

  let docRef: string | null = null;
  if (fileAbr) {
    docRef = `ABR-20${fileAbr[2]}-${fileAbr[1]}`;
    if (!bookingDate) bookingDate = `20${fileAbr[2]}-${fileAbr[1]}-01`;
  } else if (textAbr) {
    const mm = monthMap[textAbr[1].toLowerCase()];
    docRef = `ABR-${textAbr[2]}-${mm}`;
    if (!bookingDate) bookingDate = `${textAbr[2]}-${mm}-01`;
  }

  return { bookingDate, docRef };
}

function extractAmountsAfter(normalized: string, labelPattern: RegExp): string[] {
  const match = normalized.match(labelPattern);
  if (!match) return [];
  const start = (match.index ?? 0) + match[0].length;
  const tail = normalized.slice(start, start + 220);
  return [...tail.matchAll(/-?\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2}/g)].map(
    (m) => m[0]
  );
}

function extractLivingConceptsUnitSplits(
  text: string | null | undefined,
  baseRef: string,
  bookingDate: string,
  fileName: string
): ParsedJournalSplit[] {
  if (typeof text !== "string" || !text.trim()) return [];
  const normalized = normalizeExtractedText(text);
  const splits: ParsedJournalSplit[] = [];

  const addUnitSplits = (
    unit: "WG-Zimmer 1" | "WG-Zimmer 2",
    code: "Z1" | "Z2",
    label: string,
    vals: string[]
  ) => {
    const [kaltRaw, nkRaw, stromRaw, internetRaw] = vals;
    const kalt = kaltRaw ? parseGermanAmount(kaltRaw) : 0;
    const nk = nkRaw ? parseGermanAmount(nkRaw) : 0;
    const strom = stromRaw ? parseGermanAmount(stromRaw) : 0;
    const internet = internetRaw ? parseGermanAmount(internetRaw) : 0;

    if (kalt > 0) {
      splits.push({
        entryType: "Einnahme",
        category: "Kaltmiete / WG",
        unit,
        docRef: `${baseRef}-${code}-MIETE`,
        amountEur: kalt,
        allocatable: false,
        status: "Bezahlt",
        note: `${label} – Kaltmiete`,
      });
    }
    if (nk > 0) {
      splits.push({
        entryType: "Einnahme",
        category: "Nebenkostenvorauszahlung",
        unit,
        docRef: `${baseRef}-${code}-NK`,
        amountEur: nk,
        allocatable: true,
        status: "Bezahlt",
        note: `${label} – NK-Vorauszahlung`,
      });
    }
    if (strom > 0) {
      splits.push({
        entryType: "Einnahme",
        category: "Nebenkostenvorauszahlung",
        unit,
        docRef: `${baseRef}-${code}-STROM`,
        amountEur: strom,
        allocatable: true,
        status: "Bezahlt",
        note: `${label} – Abschlag Strom (optional)`,
        excludeFromMonthlyContribution: true,
      });
    }
    if (internet > 0) {
      splits.push({
        entryType: "Einnahme",
        category: "Nebenkostenvorauszahlung",
        unit,
        docRef: `${baseRef}-${code}-INTERNET`,
        amountEur: internet,
        allocatable: true,
        status: "Bezahlt",
        note: `${label} – Abschlag Internet (optional)`,
        excludeFromMonthlyContribution: true,
      });
    }
  };

  const z1Vals = extractAmountsAfter(
    normalized,
    /Gadhga[hd]i,\s*Samiha(?:\s+1)?/i
  );
  if (z1Vals.length >= 2) {
    addUnitSplits("WG-Zimmer 1", "Z1", "Zimmer 1 (Gadhgadhi, Samiha)", z1Vals);
  }

  const z2Vals = extractAmountsAfter(normalized, /Plahina,\s*Valeria(?:\s+2)?/i);
  if (z2Vals.length >= 2) {
    addUnitSplits("WG-Zimmer 2", "Z2", "Zimmer 2 (Plahina, Valeria)", z2Vals);
  }

  const kellerVals = extractAmountsAfter(normalized, /Keller\s+Lutze,\s*Tom/i);
  const kellerAmount =
    kellerVals.length > 0
      ? parseGermanAmount(kellerVals[kellerVals.length - 1])
      : 0;
  if (kellerAmount > 0) {
    splits.push({
      entryType: "Einnahme",
      category: "Kaltmiete / WG",
      unit: "Kellerabteil",
      docRef: `${baseRef}-KELLER`,
      amountEur: kellerAmount,
      allocatable: false,
      status: "Bezahlt",
      note: "Kellerabteil (Lutze, Tom)",
    });
  }

  const wegVals = extractAmountsAfter(normalized, /Hausgeld\s+WEG/i);
  if (wegVals.length > 0) {
    const wegAmount = parseGermanAmount(wegVals[0]);
    if (wegAmount > 0) {
      splits.push({
        entryType: "Ausgabe",
        category: "Hausgeld",
        unit: "WE 14 Gesamt",
        docRef: `${baseRef}-WEG`,
        amountEur: wegAmount,
        allocatable: true,
        status: "Bezahlt",
        note: "Hausgeld WEG",
      });
    }
  }

  const verwVals = extractAmountsAfter(normalized, /Verwalterpauschale/i);
  if (verwVals.length > 0) {
    const verwAmount = parseGermanAmount(verwVals[0]);
    if (verwAmount > 0) {
      splits.push({
        entryType: "Ausgabe",
        category: "Verwaltung / Buchhaltung",
        unit: "WE 14 Gesamt",
        docRef: `${baseRef}-VERW`,
        amountEur: verwAmount,
        allocatable: false,
        status: "Bezahlt",
        note: "Verwalterpauschale",
      });
    }
  }

  const pufferVals = extractAmountsAfter(
    normalized,
    /Puffer\s+für\s+Kleinstausgaben/i
  );
  if (pufferVals.length > 0) {
    const pufferAmount = parseGermanAmount(pufferVals[0]);
    if (pufferAmount > 0) {
      splits.push({
        entryType: "Ausgabe",
        category: "Puffer / Rücklage",
        unit: "WE 14 Gesamt",
        docRef: `${baseRef}-PUFFER`,
        amountEur: pufferAmount,
        allocatable: false,
        status: "Bezahlt",
        note: "[puffer] Puffer für Kleinstausgaben",
        excludeFromMonthlyContribution: true,
      });
    }
  }

  if (splits.length === 0) {
    return extractLivingConceptsSplits(normalized, bookingDate, fileName);
  }

  return splits;
}

function extractFallbackAmountEur(text: string): number | null {
  const normalized = normalizeExtractedText(text);
  const payoutMatch = normalized.match(
    /(?:Auszahlungsbetrag|Auszahlung|Überweisung|Gesamtbetrag|Saldo|Endbetrag)[^0-9-]{0,50}(-?\d{1,3}(?:\.\d{3})*,\d{2})/i
  );
  if (payoutMatch) {
    const val = parseGermanAmount(payoutMatch[1]);
    return val > 0 ? val : null;
  }
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const session = await getVerifiedImmoSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const formData = await req.formData().catch(() => null);
    const file = formData?.get("file");
    const modeParam = formData?.get("mode");
    const mode: "units" | "summary" =
      modeParam === "summary" ? "summary" : "units";

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Datei fehlt." }, { status: 400 });
    }
    if (!ALLOWED_RECEIPT_MIME.has(file.type)) {
      return NextResponse.json(
        { error: "Ungültiger Dateityp." },
        { status: 400 }
      );
    }
    if (file.size <= 0 || file.size > MAX_RECEIPT_BYTES) {
      return NextResponse.json(
        { error: "Datei zu groß (max. 10 MB)." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    let extractedText = "";
    if (file.type === "application/pdf") {
      const localText = extractPdfTextLocal(buffer);
      if (isReadableText(localText)) {
        extractedText = localText;
      } else {
        const libText = await extractPdfTextWithLibrary(buffer);
        extractedText = isReadableText(libText) ? libText : localText;
      }
    }

    const hasReadableText = isReadableText(extractedText);
    const normalizedText = hasReadableText
      ? normalizeExtractedText(extractedText)
      : "";

    const detected = detectBookingDateAndRef(normalizedText, file.name);
    const bookingDate =
      detected.bookingDate ?? `${new Date().toISOString().slice(0, 7)}-01`;
    const baseRef =
      detected.docRef ?? `ABR-${new Date().toISOString().slice(0, 7)}`;

    const splits: ParsedJournalSplit[] =
      mode === "units" && normalizedText.length > 0
        ? extractLivingConceptsUnitSplits(
            normalizedText,
            baseRef,
            bookingDate,
            file.name
          )
        : [];

    const fallbackAmount =
      normalizedText.length > 0 ? extractFallbackAmountEur(normalizedText) : null;

    const draft: ParseDraft = hasReadableText
      ? {
          bookingDate: detected.bookingDate,
          docRef: baseRef,
          entryType: "Einnahme",
          amountEur: fallbackAmount,
          category: "Kaltmiete / WG",
          allocatable: false,
          note: "Living Concepts",
          confidence: splits.length > 0 ? "high" : "medium",
          source: "text",
        }
      : {
          bookingDate: detected.bookingDate,
          docRef: detected.docRef,
          entryType: null,
          amountEur: null,
          category: null,
          allocatable: null,
          note: null,
          confidence: "low",
          source: "none",
        };

    return NextResponse.json({
      draft,
      splits,
      visionConfigured: false,
      visionUsed: false,
      readableText: hasReadableText,
      extractedTextLength: extractedText.length,
      ...(process.env.NODE_ENV !== "production"
        ? { textPreview: extractedText.slice(0, 600) }
        : {}),
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unbekannter Serverfehler";
    console.error("[POST /api/immo/receipts/parse]", err);
    return NextResponse.json(
      { error: `Beleg-Analyse fehlgeschlagen: ${message}` },
      { status: 500 }
    );
  }
}