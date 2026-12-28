"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ALLOWED_RECEIPT_MIME,
  MAX_RECEIPT_BYTES,
} from "@/lib/immoReceipt";

export interface ImmoJournalRow {
  id: string;
  booking_date: string;
  doc_ref: string;
  entry_type: "Einnahme" | "Ausgabe";
  category: string;
  unit: string | null;
  income_eur: number | string | null;
  expense_eur: number | string | null;
  allocatable: boolean | null;
  status: "Bezahlt" | "Offen";
  note: string | null;
  receipt_path?: string | null;
  receipt_name?: string | null;
  receipt_mime?: string | null;
  receipt_size?: number | null;
}

const eur = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
const toNum = (v: number | string | null | undefined) =>
  Number.isFinite(Number(v)) ? Number(v) : 0;

export function JournalTableClient({ initialRows }: { initialRows: ImmoJournalRow[] }) {
  const router = useRouter();
  const [rows, setRows] = useState<ImmoJournalRow[]>(initialRows);
  const [filter, setFilter] = useState<"ALL" | "Einnahme" | "Ausgabe" | "Offen">("ALL");
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [uploadTargetId, setUploadTargetId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (filter === "Einnahme" && row.entry_type !== "Einnahme") return false;
      if (filter === "Ausgabe" && row.entry_type !== "Ausgabe") return false;
      if (filter === "Offen" && row.status !== "Offen") return false;
      if (!q) return true;
      return (
        row.doc_ref.toLowerCase().includes(q) ||
        row.category.toLowerCase().includes(q) ||
        (row.unit ?? "").toLowerCase().includes(q) ||
        (row.note ?? "").toLowerCase().includes(q) ||
        (row.receipt_name ?? "").toLowerCase().includes(q)
      );
    });
  }, [rows, filter, query]);

  const totals = useMemo(() => {
    const income = filtered.reduce((sum, r) => sum + toNum(r.income_eur), 0);
    const expense = filtered.reduce((sum, r) => sum + toNum(r.expense_eur), 0);
    return {
      income,
      expense,
      net: income - expense,
      ownContribution: Math.max(0, expense - income),
    };
  }, [filtered]);

  const exportUrl = useMemo(() => {
    const params = new URLSearchParams();
    if (filter === "Einnahme" || filter === "Ausgabe") {
      params.set("entryType", filter);
    }
    if (filter === "Offen") {
      params.set("status", "Offen");
    }
    if (query.trim()) {
      params.set("q", query.trim());
    }
    const qs = params.toString();
    return qs ? `/api/immo/journal/export?${qs}` : "/api/immo/journal/export";
  }, [filter, query]);

  async function handleToggleStatus(row: ImmoJournalRow) {
    const nextStatus = row.status === "Bezahlt" ? "Offen" : "Bezahlt";
    setBusyId(row.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/immo/journal/${encodeURIComponent(row.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setFeedback(body.error ?? `Status-Update fehlgeschlagen (${res.status}).`);
        return;
      }
      setRows((prev) =>
        prev.map((r) => (r.id === row.id ? { ...r, status: nextStatus } : r))
      );
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(id: string) {
    setBusyId(id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/immo/journal/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setFeedback(body.error ?? `Löschen fehlgeschlagen (${res.status}).`);
        return;
      }
      setRows((prev) => prev.filter((r) => r.id !== id));
      setConfirmId((prev) => (prev === id ? null : prev));
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleOpenReceipt(row: ImmoJournalRow) {
    setBusyId(row.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/immo/journal/${encodeURIComponent(row.id)}/receipt`);
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.url) {
        setFeedback(body.error ?? `Beleg konnte nicht geladen werden (${res.status}).`);
        return;
      }
      window.open(body.url, "_blank", "noopener,noreferrer");
    } finally {
      setBusyId(null);
    }
  }

  function triggerReceiptUpload(id: string) {
    setFeedback(null);
    setUploadTargetId(id);
    fileInputRef.current?.click();
  }

  async function handleReceiptFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    const targetId = uploadTargetId;
    e.target.value = "";
    setUploadTargetId(null);

    if (!file || !targetId) return;
    if (!ALLOWED_RECEIPT_MIME.has(file.type)) {
      setFeedback("Nur PDF, JPG, PNG oder WEBP sind als Beleg erlaubt.");
      return;
    }
    if (file.size <= 0 || file.size > MAX_RECEIPT_BYTES) {
      setFeedback("Beleg darf maximal 10 MB groß sein.");
      return;
    }

    setBusyId(targetId);
    setFeedback(null);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch(`/api/immo/journal/${encodeURIComponent(targetId)}/receipt`, {
        method: "POST",
        body: formData,
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback(body.error ?? `Beleg-Upload fehlgeschlagen (${res.status}).`);
        return;
      }

      const receipt = body.receipt ?? {};
      setRows((prev) =>
        prev.map((r) =>
          r.id === targetId
            ? {
                ...r,
                receipt_path: receipt.receipt_path ?? "uploaded",
                receipt_name: receipt.receipt_name ?? file.name,
                receipt_mime: receipt.receipt_mime ?? file.type,
                receipt_size: receipt.receipt_size ?? file.size,
              }
            : r
        )
      );
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleRemoveReceipt(id: string) {
    setBusyId(id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/immo/journal/${encodeURIComponent(id)}/receipt`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setFeedback(body.error ?? `Beleg konnte nicht entfernt werden (${res.status}).`);
        return;
      }
      setRows((prev) =>
        prev.map((r) =>
          r.id === id
            ? {
                ...r,
                receipt_path: null,
                receipt_name: null,
                receipt_mime: null,
                receipt_size: null,
              }
            : r
        )
      );
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
        onChange={handleReceiptFileSelected}
        className="hidden"
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap gap-1 rounded-2xl border border-[#242E42] bg-[#111622] p-1">
          {(
            [
              ["ALL", "Alle"],
              ["Einnahme", "Einnahmen"],
              ["Ausgabe", "Ausgaben"],
              ["Offen", "Offen"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                filter === key
                  ? "bg-amber-400 text-[#111622]"
                  : "text-slate-400 hover:bg-[#171E2E] hover:text-slate-100"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Suche nach Beleg, WG-Zimmer, Notiz…"
            className="w-64 rounded-xl border border-[#242E42] bg-[#111622] px-3 py-1.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
          />
          <a
            href={exportUrl}
            className="rounded-xl border border-[#242E42] bg-[#111622] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-amber-400/50 hover:bg-[#171E2E]"
          >
            CSV
          </a>
          <a
            href={`${exportUrl}${exportUrl.includes("?") ? "&" : "?"}format=datev`}
            className="rounded-xl border border-amber-400/50 bg-amber-400/15 px-3 py-1.5 text-xs font-semibold text-amber-300 transition hover:bg-amber-400/25"
          >
            DATEV
          </a>
          <Link
            href="/immobilien/neu"
            className="rounded-xl bg-amber-400 px-4 py-1.5 text-xs font-semibold text-[#111622] transition hover:bg-amber-300"
          >
            + Buchung
          </Link>
        </div>
      </div>

      {feedback && (
        <div className="rounded-2xl border border-red-500/40 bg-red-950/50 px-4 py-2.5 text-sm text-red-300">
          {feedback}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-[#242E42] bg-[#111622] px-4 py-3 text-sm tabular-nums">
          <div className="text-xs text-slate-400">Einnahmen</div>
          <div className="mt-0.5 font-semibold text-emerald-400">{eur.format(totals.income)}</div>
        </div>
        <div className="rounded-2xl border border-[#242E42] bg-[#111622] px-4 py-3 text-sm tabular-nums">
          <div className="text-xs text-slate-400">Ausgaben</div>
          <div className="mt-0.5 font-semibold text-red-400">{eur.format(totals.expense)}</div>
        </div>
        <div className="rounded-2xl border border-[#242E42] bg-[#111622] px-4 py-3 text-sm tabular-nums">
          <div className="text-xs text-slate-400">Saldo</div>
          <div
            className={`mt-0.5 font-semibold ${
              totals.net >= 0 ? "text-emerald-400" : "text-red-400"
            }`}
          >
            {eur.format(totals.net)}
          </div>
        </div>
        <div className="rounded-2xl border border-amber-400/50 bg-[#1A1811] px-4 py-3 text-sm tabular-nums">
          <div className="text-xs text-amber-300">Eigenbeitrag</div>
          <div className="mt-0.5 font-semibold text-amber-200">
            {eur.format(totals.ownContribution)}
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-3xl border border-[#242E42] bg-[#111622]">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm tabular-nums">
            <thead className="border-b border-[#242E42] bg-[#171E2E] text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-3 py-3 whitespace-nowrap">Datum</th>
                <th className="px-3 py-3">Beleg</th>
                <th className="px-3 py-3">Kategorie</th>
                <th className="px-3 py-3">Einheit</th>
                <th className="px-3 py-3 text-right whitespace-nowrap">Betrag</th>
                <th className="px-3 py-3 whitespace-nowrap">Status</th>
                <th className="sticky right-0 bg-[#171E2E] px-3 py-3 text-right whitespace-nowrap shadow-[-8px_0_12px_-8px_rgba(0,0,0,0.65)]">
                  Aktionen
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1D2536]">
              {filtered.map((row) => {
                const amt =
                  row.entry_type === "Einnahme"
                    ? toNum(row.income_eur)
                    : toNum(row.expense_eur);
                const isBusy = busyId === row.id;
                const isConfirming = confirmId === row.id;
                const hasReceipt = Boolean(row.receipt_path || row.receipt_name);

                return (
                  <tr key={row.id} className="group transition hover:bg-[#171E2E]/75">
                    <td className="px-3 py-3 whitespace-nowrap text-slate-300">
                      {row.booking_date}
                    </td>
                    <td className="max-w-[260px] px-3 py-3">
                      <div className="truncate font-semibold text-slate-100" title={row.doc_ref}>
                        {row.doc_ref}
                      </div>
                      {row.note && (
                        <div className="line-clamp-2 text-xs text-slate-400" title={row.note}>
                          {row.note}
                        </div>
                      )}
                      {hasReceipt && (
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleOpenReceipt(row)}
                            className="max-w-[180px] truncate font-medium text-amber-300 underline-offset-2 hover:underline disabled:opacity-50"
                            title={row.receipt_name ?? "Beleg öffnen"}
                          >
                            {row.receipt_name ?? "Beleg öffnen"}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleRemoveReceipt(row.id)}
                            className="text-slate-500 hover:text-red-400 disabled:opacity-50"
                          >
                            entfernen
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-slate-300">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span>{row.category}</span>
                        {row.allocatable && (
                          <span className="rounded-full border border-amber-400/40 bg-amber-400/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                            umlagefähig
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-slate-400">{row.unit ?? "WE 14 Gesamt"}</td>
                    <td
                      className={`px-3 py-3 text-right font-semibold whitespace-nowrap ${
                        row.entry_type === "Einnahme"
                          ? "text-emerald-400"
                          : "text-red-400"
                      }`}
                    >
                      {row.entry_type === "Einnahme" ? "+" : "-"}
                      {eur.format(amt)}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleStatus(row)}
                        title="Status umschalten"
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium transition disabled:opacity-50 ${
                          row.status === "Bezahlt"
                            ? "bg-slate-800 text-slate-200 hover:bg-slate-700"
                            : "bg-amber-400/20 text-amber-300 hover:bg-amber-400/30"
                        }`}
                      >
                        {row.status}
                      </button>
                    </td>
                    <td className="sticky right-0 bg-[#111622] px-3 py-3 text-right whitespace-nowrap shadow-[-8px_0_12px_-8px_rgba(0,0,0,0.65)] group-hover:bg-[#171E2E]">
                      {isConfirming ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDelete(row.id)}
                            className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-500 disabled:opacity-50"
                          >
                            {isBusy ? "Löscht…" : "Wirklich löschen"}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmId(null)}
                            className="rounded-lg border border-[#242E42] px-2 py-1 text-xs text-slate-300 hover:bg-[#171E2E]"
                          >
                            Abbruch
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => triggerReceiptUpload(row.id)}
                            className="rounded-lg border border-[#242E42] bg-[#171E2E] px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:border-amber-400/50 hover:text-amber-200 disabled:opacity-50"
                          >
                            {hasReceipt ? "Beleg ersetzen" : "Beleg"}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmId(row.id)}
                            aria-label={`Buchung ${row.doc_ref} löschen`}
                            className="rounded-lg border border-red-500/35 px-2.5 py-1 text-xs font-medium text-red-300 transition hover:bg-red-950/60 disabled:opacity-50"
                          >
                            Löschen
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    Keine passenden Buchungen gefunden.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}