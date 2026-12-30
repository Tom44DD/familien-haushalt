"use client";

import { useMemo, useState } from "react";
import {
  buildImmoCsv,
  buildImmoDatevCsv,
  type ImmoExportProfile,
  type ImmoJournalRow,
} from "@/lib/immoExport";

interface Props {
  rows: ImmoJournalRow[];
  propertyLabel?: string;
}

function downloadTextFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function AuswertungExportBar({
  rows,
  propertyLabel = "immo-auswertung",
}: Props) {
  const [onlyMissingReceipts, setOnlyMissingReceipts] = useState(false);

  const missingCount = useMemo(
    () => rows.filter((r) => r.receipt_required && r.receipt_missing).length,
    [rows]
  );

  const visibleRows = useMemo(
    () =>
      onlyMissingReceipts
        ? rows.filter((r) => r.receipt_required && r.receipt_missing)
        : rows,
    [rows, onlyMissingReceipts]
  );

  function triggerExport(format: "csv" | "datev", profile: ImmoExportProfile) {
    const stamp = new Date().toISOString().slice(0, 10);
    const suffix = onlyMissingReceipts ? "-belege-fehlen" : "";
    const content =
      format === "csv"
        ? buildImmoCsv(visibleRows, { profile })
        : buildImmoDatevCsv(visibleRows, { profile });
    const ext = format === "csv" ? "csv" : "datev.csv";
    downloadTextFile(
      `${propertyLabel}-${profile}${suffix}-${stamp}.${ext}`,
      content,
      "text/csv;charset=utf-8"
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#242E42] bg-[#111622] px-4 py-3 text-xs">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => setOnlyMissingReceipts((v) => !v)}
          aria-pressed={onlyMissingReceipts}
          className={`rounded-xl border px-3 py-1.5 font-medium transition ${
            onlyMissingReceipts
              ? "border-amber-400 bg-amber-400/20 text-amber-200"
              : "border-[#2D3952] bg-[#171E2E] text-slate-200 hover:border-slate-500"
          }`}
        >
          Beleg-Lücken ({missingCount})
        </button>
        <span className="text-slate-400 tabular-nums">
          Aktive Basis: {visibleRows.length} Buchungen
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => triggerExport("csv", "tax_advisor")}
          className="rounded-xl border border-[#2D3952] bg-[#171E2E] px-3 py-1.5 font-medium text-slate-100 hover:border-emerald-400/60"
        >
          CSV Steuerberater
        </button>
        <button
          type="button"
          onClick={() => triggerExport("datev", "tax_advisor")}
          className="rounded-xl border border-[#2D3952] bg-[#171E2E] px-3 py-1.5 font-medium text-slate-100 hover:border-emerald-400/60"
        >
          DATEV Steuerberater
        </button>
        <button
          type="button"
          onClick={() => triggerExport("csv", "utility_settlement")}
          className="rounded-xl border border-[#2D3952] bg-[#171E2E] px-3 py-1.5 font-medium text-amber-200 hover:border-amber-400/60"
        >
          CSV Nebenkosten
        </button>
        <button
          type="button"
          onClick={() => triggerExport("datev", "utility_settlement")}
          className="rounded-xl border border-[#2D3952] bg-[#171E2E] px-3 py-1.5 font-medium text-amber-200 hover:border-amber-400/60"
        >
          DATEV Nebenkosten
        </button>
      </div>
    </div>
  );
}