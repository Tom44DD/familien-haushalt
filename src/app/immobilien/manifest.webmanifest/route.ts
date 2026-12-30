import { NextResponse } from "next/server";

export function GET() {
  return NextResponse.json(
    {
      id: "/immobilien/auswertung",
      name: "Immobilien · WE 14",
      short_name: "Immo WE 14",
      description: "Auswertung, Cashflow und Break-even für Warthaer Str. 14",
      start_url: "/immobilien/auswertung",
      scope: "/immobilien/",
      display: "standalone",
      background_color: "#0B0F17",
      theme_color: "#0B0F17",
      icons: [
        {
          src: "/immo-icon-192.png",
          sizes: "192x192",
          type: "image/png",
          purpose: "any",
        },
        {
          src: "/immo-icon-512.png",
          sizes: "512x512",
          type: "image/png",
          purpose: "any",
        },
        {
          src: "/immo-icon-maskable-512.png",
          sizes: "512x512",
          type: "image/png",
          purpose: "maskable",
        },
      ],
    },
    {
      headers: {
        "Content-Type": "application/manifest+json; charset=utf-8",
        "Cache-Control": "public, max-age=3600",
      },
    }
  );
}