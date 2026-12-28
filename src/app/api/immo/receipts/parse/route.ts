import { NextRequest, NextResponse } from "next/server";
import { getVerifiedImmoSession } from "@/lib/immoAuth";
import {
  extractDocRefFromText,
  extractLivingConceptsSplits,
  extractReceiptDraftWithVision,
  parseReceiptHeuristics,
  type ParsedJournalSplit,
} from "@/lib/immoReceiptParser";

export const dynamic = "force-dynamic";

async function extractPdfTextWithFallback(
  buffer: Buffer
): Promise<{ text: string; method: "none" | "unpdf-extract" | "pdfjs-pages"; debugError?: string }> {
  const errors: string[] = [];

  // 1. Primärer Pfad: unpdf extractText mit frischem Uint8Array-Klon
  try {
    const { extractText } = await import("unpdf");
    const result = await extractText(new Uint8Array(buffer), {
      mergePages: true,
    });
    const text = Array.isArray(result.text)
      ? result.text.join("\n")
      : typeof result.text === "string"
        ? result.text
        : "";
    if (text.trim().length > 0) {
      return { text, method: "unpdf-extract" };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    errors.push(`extractText: ${msg}`);
    console.error("[immo/receipts/parse] unpdf extractText failed:", err);
  }

  // 2. Fallback: getDocumentProxy + getTextContent über alle Seiten
  try {
    const { getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    const pageTexts: string[] = [];

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const content = await page.getTextContent();
      const pageItems = (content.items ?? []) as Array<{ str?: string; hasEOL?: boolean }>;
      const pageStr = pageItems
        .map((item) => (typeof item.str === "string" ? `${item.str}${item.hasEOL ? "\n" : " "}` : ""))
        .join("");
      if (pageStr.trim().length > 0) {
        pageTexts.push(pageStr);
      }
    }

    const merged = pageTexts.join("\n\n");
    if (merged.trim().length > 0) {
      return { text: merged, method: "pdfjs-pages" };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    errors.push(`getTextContent: ${msg}`);
    console.error("[immo/receipts/parse] pdfjs getTextContent failed:", err);
  }

  return {
    text: "",
    method: "none",
    ...(errors.length > 0 ? { debugError: errors.join(" | ") } : {}),
  };
}

export async function POST(req: NextRequest) {
  const session = await getVerifiedImmoSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const formData = await req.formData().catch(() => null);
  const file = formData?.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Datei fehlt" }, { status: 400 });
  }

  const isPdf =
    file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  const isImage = file.type.startsWith("image/");

  if (!isPdf && !isImage) {
    return NextResponse.json(
      { error: "Nur PDF- oder Bilddateien werden unterstützt" },
      { status: 400 }
    );
  }

  if (file.size > 15 * 1024 * 1024) {
    return NextResponse.json(
      { error: "Datei ist zu groß (max. 15 MB)" },
      { status: 400 }
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const visionConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());

  let extractedText = "";
  let extractionMethod: "none" | "unpdf-extract" | "pdfjs-pages" = "none";
  let debugError: string | undefined;

  if (isPdf) {
    const extracted = await extractPdfTextWithFallback(buffer);
    extractedText = extracted.text;
    extractionMethod = extracted.method;
    debugError = extracted.debugError;
  }

  const textDraft = isPdf ? parseReceiptHeuristics(extractedText) : null;
  const initialDate =
    textDraft?.bookingDate ?? new Date().toISOString().slice(0, 10);
  const textSplits = isPdf
    ? extractLivingConceptsSplits(extractedText, initialDate, file.name)
    : [];

  let draft = textDraft;
  let splits: ParsedJournalSplit[] = textSplits;
  let visionUsed = false;

  const needsVisionFallback =
    visionConfigured &&
    (isImage ||
      extractedText.trim().length < 40 ||
      !textDraft?.amountEur ||
      !textDraft?.docRef ||
      textDraft.confidence === "low");

  if (needsVisionFallback) {
    const visionResult = await extractReceiptDraftWithVision({
      fileBuffer: buffer,
      mimeType: isPdf ? "application/pdf" : file.type,
      fileName: file.name,
    });

    if (visionResult) {
      const visionDraft = visionResult.draft;
      visionUsed = true;
      draft = {
        bookingDate: visionDraft.bookingDate ?? textDraft?.bookingDate ?? null,
        docRef: visionDraft.docRef ?? textDraft?.docRef ?? null,
        entryType: visionDraft.entryType ?? textDraft?.entryType ?? null,
        amountEur: visionDraft.amountEur ?? textDraft?.amountEur ?? null,
        category: visionDraft.category ?? textDraft?.category ?? null,
        allocatable: visionDraft.allocatable ?? textDraft?.allocatable ?? null,
        note: visionDraft.note ?? textDraft?.note ?? `Beleg-Import (${file.name})`,
        confidence: visionDraft.confidence,
        source: "vision",
      };

      if (visionResult.splits.length > splits.length) {
        splits = visionResult.splits;
      }
    }
  }

  const fallbackDate =
    draft?.bookingDate ?? new Date().toISOString().slice(0, 10);
  const extractedRef = isPdf
    ? extractDocRefFromText(extractedText, file.name, fallbackDate)
    : null;
  const resolvedDocRef = draft?.docRef ?? extractedRef;

  if (draft) {
    draft = {
      ...draft,
      docRef: resolvedDocRef,
      note:
        draft.note ??
        (resolvedDocRef
          ? `PDF-Import (${resolvedDocRef})`
          : `Beleg-Import (${file.name})`),
    };
  }

  if (splits.length === 0 && isPdf) {
    splits = extractLivingConceptsSplits(extractedText, fallbackDate, file.name);
  }

  return NextResponse.json({
    draft,
    splits,
    mode: splits.length > 0 ? "split" : "single",
    visionUsed,
    visionConfigured,
    extractedTextLength: extractedText.trim().length,
    extractionMethod,
    ...(process.env.NODE_ENV !== "production" && debugError ? { debugError } : {}),
    fileName: file.name,
  });
}