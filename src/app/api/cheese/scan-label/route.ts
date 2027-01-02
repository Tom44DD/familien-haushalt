import { NextRequest, NextResponse } from "next/server";
import type { MilkType, ScannedCheeseLabel } from "@/types/cheese";

const MAX_FILE_BYTES = 8 * 1024 * 1024; // 8 MB

function normalizeMilkType(raw: unknown): MilkType | null {
  if (raw === "cow" || raw === "goat" || raw === "sheep" || raw === "mixed") {
    return raw;
  }
  return null;
}

function cleanNullableString(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export async function POST(req: NextRequest) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY ist auf dem Server nicht konfiguriert." },
        { status: 500 }
      );
    }

    const formData = await req.formData();
    const file = formData.get("image");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Kein Bild im Request gefunden (Feld 'image')." },
        { status: 400 }
      );
    }

    if (!file.type.startsWith("image/")) {
      return NextResponse.json(
        { error: "Nur Bilddateien sind erlaubt." },
        { status: 400 }
      );
    }

    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { error: "Bild ist zu groß (maximal 8 MB)." },
        { status: 413 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const base64Data = Buffer.from(arrayBuffer).toString("base64");

    const prompt = [
      "Analysiere dieses Foto eines Käse-Etiketts (Supermarkt oder Käsetheke).",
      "Extrahiere strukturierte Daten auf Deutsch und erfinde nichts, was nicht erkennbar ist.",
      "Falls ein Feld nicht sicher lesbar ist, gib null zurück.",
      "Für milk_type nutze ausschließlich: 'cow' (Kuhmilch), 'goat' (Ziegenmilch), 'sheep' (Schafsmilch), 'mixed' (Gemischt) oder null.",
      "In notes kannst du Fett i. Tr., Reifezeit oder besondere Hinweise kurz zusammenfassen.",
    ].join(" ");

    const geminiUrl =
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent";

    const response = await fetch(geminiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              {
                inline_data: {
                  mime_type: file.type,
                  data: base64Data,
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: "application/json",
          responseSchema: {
            type: "OBJECT",
            properties: {
              name: { type: "STRING", nullable: true },
              milk_type: {
                type: "STRING",
                enum: ["cow", "goat", "sheep", "mixed"],
                nullable: true,
              },
              cheese_type: { type: "STRING", nullable: true },
              origin: { type: "STRING", nullable: true },
              notes: { type: "STRING", nullable: true },
            },
          },
        },
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      return NextResponse.json(
        { error: `Vision-API Fehler (${response.status}): ${errText}` },
        { status: 502 }
      );
    }

    const data = (await response.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };

    const rawJson =
      data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? "{}";

    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(rawJson) as Record<string, unknown>;
    } catch {
      return NextResponse.json(
        { error: "Antwort der Etiketten-Erkennung war kein gültiges JSON." },
        { status: 502 }
      );
    }

    const result: ScannedCheeseLabel = {
      name: cleanNullableString(parsed.name),
      milkType: normalizeMilkType(parsed.milk_type),
      cheeseType: cleanNullableString(parsed.cheese_type),
      origin: cleanNullableString(parsed.origin),
      notes: cleanNullableString(parsed.notes),
    };

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unbekannter Fehler beim Etiketten-Scan.",
      },
      { status: 500 }
    );
  }
}