import { NextRequest, NextResponse } from "next/server";
import { getVerifiedImmoSession } from "@/lib/immoAuth";
import {
  extractLivingConceptsSplits,
  extractReceiptDraftWithVision,
  parseReceiptHeuristics,
  type ParsedJournalSplit,
} from "@/lib/immoReceiptParser";

export const dynamic = "force-dynamic";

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

  let extractedText = "";
  if (isPdf) {
    try {
      const { extractText } = await import("unpdf");
      const result = await extractText(new Uint8Array(buffer), { mergePages: true });
      extractedText = typeof result.text === "string" ? result.text : "";
    } catch {
      extractedText = "";
    }
  }

  const textDraft = isPdf ? parseReceiptHeuristics(extractedText) : null;
  const initialDate =
    textDraft?.bookingDate ?? new Date().toISOString().slice(0, 10);
  const textSplits = isPdf
    ? extractLivingConceptsSplits(extractedText, initialDate)
    : [];

  const needsVisionFallback =
    isImage ||
    extractedText.trim().length < 40 ||
    !textDraft?.amountEur ||
    textDraft.confidence === "low" ||
    textSplits.length < 2;

  let draft = textDraft;
  let splits: ParsedJournalSplit[] = textSplits;
  let visionUsed = false;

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
  if (splits.length === 0 && isPdf) {
    splits = extractLivingConceptsSplits(extractedText, fallbackDate);
  }

  return NextResponse.json({
    draft,
    splits,
    mode: splits.length > 0 ? "split" : "single",
    visionUsed,
    visionConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    fileName: file.name,
  });
}