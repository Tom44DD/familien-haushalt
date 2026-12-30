"use client";

import { Fragment, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ALLOWED_RECEIPT_MIME,
  MAX_RECEIPT_BYTES,
} from "@/lib/immoReceipt";
import {
  JournalEditModal,
  type EditableJournalEntry,
} from "@/components/immo/JournalEditModal";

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
  retained_by_management?: boolean | null;
  status: "Bezahlt" | "Offen";
  note: string | null;
  receipt_path?: string | null;
  receipt_name?: string | null;
  receipt_mime?: string | null;
  receipt_size?: number | null;
  receipt_required?: boolean | null;
  receipt_missing?: boolean | null;
}

interface JournalGroup {
  key: string;
  baseRef: string;
  bookingDate: string;
  unit: string;
  rows: ImmoJournalRow[];
  income: number;
  expense: number;
  retainedIncome: number;
  net: number;
  hasAllocatable: boolean;
  openCount: number;
  missingReceiptCount: number;
  primaryReceiptRow: ImmoJournalRow | null;
  isCollapsible: boolean;
}

type FilterMode =
  | "ALL"
  | "Einnahme"
  | "Ausgabe"
  | "Offen"
  | "Belegpflicht"
  | "OhneBeleg"
  | "Einbehalten";

type ExportProfile = "tax_advisor" | "utility_settlement";

const eur = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
const deDate = new Intl.DateTimeFormat("de-DE", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const toNum = (v: number | string | null | undefined) =>
  Number.isFinite(Number(v)) ? Number(v) : 0;

function formatGermanDate(iso: string): string {
  const m = iso.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  return deDate.format(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

function isCapexCategory(category: string): boolean {
  return /capex|renov|sanier|anschaff|notar|grundbuch|makler|grunderwerb/i.test(
    category
  );
}

function isReceiptRequired(row: ImmoJournalRow): boolean {
  if (typeof row.receipt_required === "boolean") return row.receipt_required;
  return row.entry_type === "Ausgabe" || isCapexCategory(row.category);
}

function hasUploadedReceipt(row: ImmoJournalRow): boolean {
  return Boolean(row.receipt_path || row.receipt_name);
}

function isReceiptMissing(row: ImmoJournalRow): boolean {
  if (typeof row.receipt_missing === "boolean") {
    return row.receipt_missing && !hasUploadedReceipt(row);
  }
  return isReceiptRequired(row) && !hasUploadedReceipt(row);
}

function isRetainedByManagement(row: ImmoJournalRow): boolean {
  return Boolean(row.retained_by_management);
}

function deriveGroupKey(row: ImmoJournalRow): string {
  const ref = row.doc_ref.trim().toUpperCase();
  const unit = (row.unit ?? "WE 14 Gesamt").trim().toUpperCase();

  const abrMatch = ref.match(/^(ABR-\d{4}-\d{2})/);
  if (abrMatch) {
    return abrMatch[1];
  }

  const suffixStripped = ref.replace(
    /[-_\s]*(Z1|Z2|KELLER|WE14|MIETE|NK|VERW|WEG|PUFFER|STROM|INTERNET|RET|GESAMT|\d+)$/i,
    ""
  );
  if (suffixStripped !== ref && suffixStripped.length >= 4) {
    return `${row.booking_date}::${suffixStripped}::${unit}`;
  }

  return `SINGLE::${row.id}`;
}

export function JournalTableClient({ initialRows }: { initialRows: ImmoJournalRow[] }) {
  const router = useRouter();
  const [rows, setRows] = useState<ImmoJournalRow[]>(initialRows);
  const [filter, setFilter] = useState<FilterMode>("ALL");
  const [includeRetained, setIncludeRetained] = useState(false);
  const [exportProfile, setExportProfile] = useState<ExportProfile>("tax_advisor");
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [confirmGroupKey, setConfirmGroupKey] = useState<string | null>(null);
  const [busyGroupKey, setBusyGroupKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [uploadTargetId, setUploadTargetId] = useState<string | null>(null);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [editingEntry, setEditingEntry] = useState<EditableJournalEntry | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stats = useMemo(() => {
    const requiredRows = rows.filter((r) => isReceiptRequired(r));
    const missingRows = rows.filter((r) => isReceiptMissing(r));
    const missingExpenseSum = missingRows.reduce(
      (sum, r) => sum + toNum(r.expense_eur),
      0
    );
    const retainedRows = rows.filter((r) => isRetainedByManagement(r));
    const retainedSum = retainedRows.reduce(
      (sum, r) => sum + toNum(r.income_eur),
      0
    );
    return {
      requiredCount: requiredRows.length,
      missingCount: missingRows.length,
      missingExpenseSum,
      retainedCount: retainedRows.length,
      retainedSum,
    };
  }, [rows]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((row) => {
      const retained = isRetainedByManagement(row);

      if (filter === "Einbehalten") {
        if (!retained) return false;
      } else if (!includeRetained && retained) {
        return false;
      }

      if (filter === "Einnahme" && row.entry_type !== "Einnahme") return false;
      if (filter === "Ausgabe" && row.entry_type !== "Ausgabe") return false;
      if (filter === "Offen" && row.status !== "Offen") return false;
      if (filter === "Belegpflicht" && !isReceiptRequired(row)) return false;
      if (filter === "OhneBeleg" && !isReceiptMissing(row)) return false;
      if (exportProfile === "utility_settlement" && !row.allocatable) return false;
      if (!q) return true;
      return (
        row.doc_ref.toLowerCase().includes(q) ||
        row.category.toLowerCase().includes(q) ||
        (row.unit ?? "").toLowerCase().includes(q) ||
        (row.note ?? "").toLowerCase().includes(q) ||
        (row.receipt_name ?? "").toLowerCase().includes(q)
      );
    });
  }, [rows, filter, includeRetained, exportProfile, query]);

  const groups = useMemo<JournalGroup[]>(() => {
    const map = new Map<string, ImmoJournalRow[]>();
    const order: string[] = [];

    for (const row of filtered) {
      const key = deriveGroupKey(row);
      if (!map.has(key)) {
        map.set(key, []);
        order.push(key);
      }
      map.get(key)!.push(row);
    }

    return order.map((key) => {
      const groupRows = map.get(key)!;
      const isCollapsible = !key.startsWith("SINGLE::") && groupRows.length >= 2;
      const cashflowRows = groupRows.filter((r) => !isRetainedByManagement(r));
      const income = cashflowRows.reduce((sum, r) => sum + toNum(r.income_eur), 0);
      const expense = cashflowRows.reduce((sum, r) => sum + toNum(r.expense_eur), 0);
      const retainedIncome = groupRows
        .filter((r) => isRetainedByManagement(r))
        .reduce((sum, r) => sum + toNum(r.income_eur), 0);
      const hasAllocatable = groupRows.some((r) => Boolean(r.allocatable));
      const openCount = groupRows.filter((r) => r.status === "Offen").length;
      const missingReceiptCount = groupRows.filter((r) => isReceiptMissing(r)).length;
      const primaryReceiptRow =
        groupRows.find((r) => hasUploadedReceipt(r)) ?? null;

      const uniqueUnits = Array.from(
        new Set(groupRows.map((r) => r.unit ?? "WE 14 Gesamt"))
      );
      const unitSummary =
        uniqueUnits.length > 1 ? `${uniqueUnits.length} Einheiten` : uniqueUnits[0];

      const keyParts = key.split("::");
      const baseRef = isCollapsible
        ? key.startsWith("ABR-")
          ? keyParts[0]
          : keyParts[1] ?? groupRows[0].doc_ref
        : groupRows[0].doc_ref;

      return {
        key,
        baseRef,
        bookingDate: groupRows[0].booking_date,
        unit: unitSummary,
        rows: groupRows,
        income,
        expense,
        retainedIncome,
        net: income - expense,
        hasAllocatable,
        openCount,
        missingReceiptCount,
        primaryReceiptRow,
        isCollapsible,
      };
    });
  }, [filtered]);

  const totals = useMemo(() => {
    const cashflowRows = filtered.filter((r) => !isRetainedByManagement(r));
    const income = cashflowRows.reduce((sum, r) => sum + toNum(r.income_eur), 0);
    const expense = cashflowRows.reduce((sum, r) => sum + toNum(r.expense_eur), 0);
    const retained = filtered
      .filter((r) => isRetainedByManagement(r))
      .reduce((sum, r) => sum + toNum(r.income_eur), 0);
    return {
      income,
      expense,
      net: income - expense,
      retained,
      ownContribution: Math.max(0, expense - income),
    };
  }, [filtered]);

  const exportUrl = useMemo(() => {
    const params = new URLSearchParams();
    params.set("profile", exportProfile);
    if (exportProfile === "utility_settlement") {
      params.set("allocatable", "true");
    }
    if (filter === "Einnahme" || filter === "Ausgabe") {
      params.set("entryType", filter);
    }
    if (filter === "Offen") {
      params.set("status", "Offen");
    }
    if (filter === "Belegpflicht") {
      params.set("receiptRequired", "true");
    }
    if (filter === "OhneBeleg") {
      params.set("receiptMissing", "true");
    }
    if (filter === "Einbehalten" || includeRetained) {
      params.set("includeRetained", "true");
    }
    if (query.trim()) {
      params.set("q", query.trim());
    }
    const qs = params.toString();
    return qs ? `/api/immo/journal/export?${qs}` : "/api/immo/journal/export";
  }, [exportProfile, filter, includeRetained, query]);

  function toggleGroup(key: string) {
    setExpandedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function openEditModal(row: ImmoJournalRow) {
    setFeedback(null);
    setConfirmId(null);
    setConfirmGroupKey(null);
    setEditingEntry({
      id: row.id,
      booking_date: row.booking_date,
      doc_ref: row.doc_ref,
      entry_type: row.entry_type,
      income_eur: toNum(row.income_eur),
      expense_eur: toNum(row.expense_eur),
      category: row.category,
      unit: row.unit ?? "WE 14 Gesamt",
      allocatable: Boolean(row.allocatable),
      status: row.status,
      note: row.note,
    });
  }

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

  async function handleToggleRetained(row: ImmoJournalRow) {
    const nextRetained = !isRetainedByManagement(row);
    setBusyId(row.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/immo/journal/${encodeURIComponent(row.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ retained_by_management: nextRetained }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setFeedback(
          body.error ?? `Einbehalt-Update fehlgeschlagen (${res.status}).`
        );
        return;
      }
      setRows((prev) =>
        prev.map((r) =>
          r.id === row.id ? { ...r, retained_by_management: nextRetained } : r
        )
      );
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleReceiptRequired(row: ImmoJournalRow) {
    const nextRequired = !isReceiptRequired(row);
    const nextMissing = nextRequired && !hasUploadedReceipt(row);
    setBusyId(row.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/immo/entries/${encodeURIComponent(row.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          receiptRequired: nextRequired,
          receiptMissing: nextMissing,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setFeedback(
          body.error ?? `Belegpflicht-Update fehlgeschlagen (${res.status}).`
        );
        return;
      }
      setRows((prev) =>
        prev.map((r) =>
          r.id === row.id
            ? {
                ...r,
                receipt_required: nextRequired,
                receipt_missing: nextMissing,
              }
            : r
        )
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

  async function handleDeleteGroup(group: JournalGroup) {
    const ids = group.rows.map((r) => r.id);
    if (ids.length === 0) return;

    setBusyGroupKey(group.key);
    setFeedback(null);

    try {
      const deletedIds = new Set<string>();
      const failed: string[] = [];

      for (const id of ids) {
        const res = await fetch(`/api/immo/journal/${encodeURIComponent(id)}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          failed.push(id);
        } else {
          deletedIds.add(id);
        }
      }

      if (deletedIds.size > 0) {
        setRows((prev) => prev.filter((r) => !deletedIds.has(r.id)));
        router.refresh();
      }

      if (failed.length > 0) {
        setFeedback(
          `Abrechnung ${group.baseRef} nur teilweise gelöscht (${deletedIds.size}/${ids.length} Positionen entfernt). Bitte Reste prüfen.`
        );
      } else {
        setConfirmGroupKey(null);
        setExpandedGroups((prev) => {
          const next = { ...prev };
          delete next[group.key];
          return next;
        });
      }
    } finally {
      setBusyGroupKey(null);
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
                receipt_missing: false,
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
                receipt_missing: isReceiptRequired(r),
              }
            : r
        )
      );
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  function renderSingleRow(row: ImmoJournalRow, isChild = false) {
    const amt =
      row.entry_type === "Einnahme"
        ? toNum(row.income_eur)
        : toNum(row.expense_eur);
    const isBusy = busyId === row.id || busyGroupKey !== null;
    const isConfirming = confirmId === row.id;
    const hasReceipt = hasUploadedReceipt(row);
    const required = isReceiptRequired(row);
    const missing = isReceiptMissing(row);
    const retained = isRetainedByManagement(row);

    return (
      <tr
        key={row.id}
        className={`group transition ${
          isChild
            ? "bg-[#0D121C]/90 hover:bg-[#151C2B]"
            : "hover:bg-[#171E2E]/75"
        }`}
      >
        <td className="px-3 py-3 whitespace-nowrap text-slate-300">
          {isChild ? (
            <span className="pl-5 text-slate-500">↳</span>
          ) : (
            formatGermanDate(row.booking_date)
          )}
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
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
            {hasReceipt ? (
              <>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleOpenReceipt(row)}
                  className="max-w-[180px] truncate font-medium text-amber-300 underline-offset-2 hover:underline disabled:opacity-50"
                  title={row.receipt_name ?? "Beleg öffnen"}
                >
                  {row.receipt_name ?? "Beleg öffnen"}
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleRemoveReceipt(row.id)}
                  className="text-slate-500 hover:text-red-400 disabled:opacity-50"
                >
                  entfernen
                </button>
              </>
            ) : missing ? (
              <span className="rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-300">
                Beleg fehlt
              </span>
            ) : null}
          </div>
        </td>
        <td className="px-3 py-3 text-slate-300">
          <div className="flex flex-wrap items-center gap-1.5">
            <span>{row.category}</span>
            {row.allocatable && (
              <span className="rounded-full border border-amber-400/40 bg-amber-400/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                umlagefähig
              </span>
            )}
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleToggleRetained(row)}
              title="Einbehalt durch Verwaltung umschalten"
              className={`rounded-full border px-2 py-0.5 text-[10px] font-medium transition disabled:opacity-50 ${
                retained
                  ? "border-violet-400/45 bg-violet-400/15 text-violet-200 hover:bg-violet-400/25"
                  : "border-slate-700 bg-slate-800/70 text-slate-400 hover:text-slate-200"
              }`}
            >
              {retained ? "einbehalten" : "ausgezahlt"}
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleToggleReceiptRequired(row)}
              title="Belegpflicht umschalten"
              className={`rounded-full border px-2 py-0.5 text-[10px] font-medium transition disabled:opacity-50 ${
                required
                  ? "border-sky-400/35 bg-sky-400/10 text-sky-300 hover:bg-sky-400/20"
                  : "border-slate-700 bg-slate-800/70 text-slate-400 hover:text-slate-200"
              }`}
            >
              {required ? "belegpflichtig" : "ohne Pflicht"}
            </button>
          </div>
        </td>
        <td className="px-3 py-3 text-slate-400">{row.unit ?? "WE 14 Gesamt"}</td>
        <td
          className={`px-3 py-3 text-right font-semibold whitespace-nowrap ${
            retained
              ? "text-violet-300"
              : row.entry_type === "Einnahme"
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
            onClick={() => void handleToggleStatus(row)}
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
        <td
          className={`sticky right-0 px-3 py-3 text-right whitespace-nowrap shadow-[-8px_0_12px_-8px_rgba(0,0,0,0.65)] ${
            isChild
              ? "bg-[#0D121C] group-hover:bg-[#151C2B]"
              : "bg-[#111622] group-hover:bg-[#171E2E]"
          }`}
        >
          {isConfirming ? (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleDelete(row.id)}
                className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-500 disabled:opacity-50"
              >
                {busyId === row.id ? "Löscht…" : "Wirklich löschen"}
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
                onClick={() => openEditModal(row)}
                className="rounded-lg border border-[#242E42] bg-[#171E2E] px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:border-amber-400/50 hover:text-amber-200 disabled:opacity-50"
              >
                Bearbeiten
              </button>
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
                onClick={() => {
                  setConfirmGroupKey(null);
                  setConfirmId(row.id);
                }}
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
              ["Belegpflicht", `Belegpflicht (${stats.requiredCount})`],
              ["OhneBeleg", `Ohne Beleg (${stats.missingCount})`],
              ["Einbehalten", `Einbehalten (${stats.retainedCount})`],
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
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-violet-400/35 bg-violet-950/25 px-3 py-1.5 text-xs font-medium text-violet-200">
            <input
              type="checkbox"
              checked={includeRetained || filter === "Einbehalten"}
              disabled={filter === "Einbehalten"}
              onChange={(e) => setIncludeRetained(e.target.checked)}
              className="rounded border-violet-400/50 bg-[#111622] text-violet-400 focus:ring-violet-400"
            />
            Einbehalte einblenden
          </label>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Suche nach Beleg, WG-Zimmer, Notiz…"
            className="w-64 rounded-xl border border-[#242E42] bg-[#111622] px-3 py-1.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
          />
          <select
            aria-label="Export-Profil"
            value={exportProfile}
            onChange={(e) => setExportProfile(e.target.value as ExportProfile)}
            className="rounded-xl border border-[#242E42] bg-[#111622] px-3 py-1.5 text-xs font-semibold text-slate-200 focus:border-amber-400 focus:outline-none"
          >
            <option value="tax_advisor">Steuerberater (DATEV)</option>
            <option value="utility_settlement">Nebenkosten / WG</option>
          </select>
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

      {stats.missingCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rose-500/35 bg-rose-950/30 px-4 py-2.5 text-xs text-rose-200">
          <span>
            <strong>{stats.missingCount}</strong> belegpflichtige Buchungen ohne Beleg (Ausgaben:{" "}
            <strong className="tabular-nums">{eur.format(stats.missingExpenseSum)}</strong>)
          </span>
          {filter !== "OhneBeleg" && (
            <button
              type="button"
              onClick={() => setFilter("OhneBeleg")}
              className="rounded-lg border border-rose-400/40 bg-rose-500/15 px-2.5 py-1 font-semibold text-rose-200 hover:bg-rose-500/25"
            >
              Nur fehlende Belege anzeigen
            </button>
          )}
        </div>
      )}

      {feedback && (
        <div className="rounded-2xl border border-red-500/40 bg-red-950/50 px-4 py-2.5 text-sm text-red-300">
          {feedback}
        </div>
      )}

      <div className={`grid gap-3 ${stats.retainedCount > 0 ? "sm:grid-cols-5" : "sm:grid-cols-4"}`}>
        <div className="rounded-2xl border border-[#242E42] bg-[#111622] px-4 py-3 text-sm tabular-nums">
          <div className="text-xs text-slate-400">Einnahmen (Cashflow)</div>
          <div className="mt-0.5 font-semibold text-emerald-400">{eur.format(totals.income)}</div>
        </div>
        <div className="rounded-2xl border border-[#242E42] bg-[#111622] px-4 py-3 text-sm tabular-nums">
          <div className="text-xs text-slate-400">Ausgaben</div>
          <div className="mt-0.5 font-semibold text-red-400">{eur.format(totals.expense)}</div>
        </div>
        <div className="rounded-2xl border border-[#242E42] bg-[#111622] px-4 py-3 text-sm tabular-nums">
          <div className="text-xs text-slate-400">Saldo (Cashflow)</div>
          <div
            className={`mt-0.5 font-semibold ${
              totals.net >= 0 ? "text-emerald-400" : "text-red-400"
            }`}
          >
            {eur.format(totals.net)}
          </div>
        </div>
        {stats.retainedCount > 0 && (
          <div className="rounded-2xl border border-violet-400/40 bg-[#171324] px-4 py-3 text-sm tabular-nums">
            <div className="text-xs text-violet-300">Einbehalten (Gegenrechnung)</div>
            <div className="mt-0.5 font-semibold text-violet-200">
              {eur.format(totals.retained)}
            </div>
          </div>
        )}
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
              {groups.map((group) => {
                if (!group.isCollapsible) {
                  return renderSingleRow(group.rows[0], false);
                }

                const isExpanded = Boolean(expandedGroups[group.key]);

                return (
                  <FragmentGroupRows
                    key={group.key}
                    group={group}
                    isExpanded={isExpanded}
                    busyId={busyId}
                    isBusyGroup={busyGroupKey === group.key}
                    isConfirmingGroup={confirmGroupKey === group.key}
                    onToggle={() => toggleGroup(group.key)}
                    onOpenReceipt={handleOpenReceipt}
                    onRequestDeleteGroup={() => {
                      setConfirmId(null);
                      setConfirmGroupKey(group.key);
                    }}
                    onConfirmDeleteGroup={() => void handleDeleteGroup(group)}
                    onCancelDeleteGroup={() => setConfirmGroupKey(null)}
                    renderChild={(row) => renderSingleRow(row, true)}
                  />
                );
              })}
              {groups.length === 0 && (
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

      <JournalEditModal
        entry={editingEntry}
        onClose={() => setEditingEntry(null)}
        onSaved={(updated) => {
          const nextType: "Einnahme" | "Ausgabe" =
            updated.entry_type ??
            (Number(updated.income_eur) > 0 ? "Einnahme" : "Ausgabe");

          setRows((prev) =>
            prev.map((r) =>
              r.id === updated.id
                ? {
                    ...r,
                    booking_date: updated.booking_date,
                    doc_ref: updated.doc_ref,
                    entry_type: nextType,
                    income_eur: updated.income_eur,
                    expense_eur: updated.expense_eur,
                    category: updated.category,
                    unit: updated.unit,
                    allocatable: updated.allocatable,
                    status: updated.status,
                    note: updated.note,
                  }
                : r
            )
          );
          router.refresh();
        }}
        onDeleted={(deletedId) => {
          setRows((prev) => prev.filter((r) => r.id !== deletedId));
          router.refresh();
        }}
      />
    </div>
  );
}

function FragmentGroupRows({
  group,
  isExpanded,
  busyId,
  isBusyGroup,
  isConfirmingGroup,
  onToggle,
  onOpenReceipt,
  onRequestDeleteGroup,
  onConfirmDeleteGroup,
  onCancelDeleteGroup,
  renderChild,
}: {
  group: JournalGroup;
  isExpanded: boolean;
  busyId: string | null;
  isBusyGroup: boolean;
  isConfirmingGroup: boolean;
  onToggle: () => void;
  onOpenReceipt: (row: ImmoJournalRow) => Promise<void>;
  onRequestDeleteGroup: () => void;
  onConfirmDeleteGroup: () => void;
  onCancelDeleteGroup: () => void;
  renderChild: (row: ImmoJournalRow) => ReactNode;
}) {
  return (
    <Fragment>
      <tr className="group bg-[#141B2B]/80 transition hover:bg-[#1B2438]">
        <td className="px-3 py-3 whitespace-nowrap text-slate-300">
          {formatGermanDate(group.bookingDate)}
        </td>
        <td className="max-w-[280px] px-3 py-3">
          <button
            type="button"
            onClick={onToggle}
            className="flex items-center gap-2 text-left font-semibold text-amber-200 hover:text-amber-100"
          >
            <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-[#0B0F17] text-xs text-amber-300">
              {isExpanded ? "▾" : "▸"}
            </span>
            <span className="truncate">{group.baseRef}</span>
          </button>
          <div className="mt-1 flex flex-wrap items-center gap-2 pl-7 text-xs text-slate-400">
            <span>{group.rows.length} Positionen</span>
            <span>·</span>
            <span className="text-emerald-400">+{eur.format(group.income)}</span>
            <span className="text-red-400">-{eur.format(group.expense)}</span>
            {group.retainedIncome > 0 && (
              <span className="rounded-full border border-violet-400/40 bg-violet-400/15 px-1.5 py-0.5 text-[10px] font-semibold text-violet-200">
                {eur.format(group.retainedIncome)} einbehalten
              </span>
            )}
            {group.missingReceiptCount > 0 && (
              <span className="rounded-full border border-rose-500/40 bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300">
                {group.missingReceiptCount} ohne Beleg
              </span>
            )}
            {group.primaryReceiptRow && (
              <button
                type="button"
                disabled={busyId === group.primaryReceiptRow.id || isBusyGroup}
                onClick={() => void onOpenReceipt(group.primaryReceiptRow!)}
                className="font-medium text-amber-300 underline-offset-2 hover:underline disabled:opacity-50"
              >
                {group.primaryReceiptRow.receipt_name ?? "Beleg öffnen"}
              </button>
            )}
          </div>
        </td>
        <td className="px-3 py-3 text-slate-300">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium text-slate-200">Monatsabrechnung</span>
            {group.hasAllocatable && (
              <span className="rounded-full border border-amber-400/40 bg-amber-400/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                teils umlagefähig
              </span>
            )}
          </div>
        </td>
        <td className="px-3 py-3 text-slate-400">{group.unit}</td>
        <td
          className={`px-3 py-3 text-right font-semibold whitespace-nowrap ${
            group.net >= 0 ? "text-emerald-400" : "text-red-400"
          }`}
        >
          {group.net >= 0 ? "+" : ""}
          {eur.format(group.net)}
        </td>
        <td className="px-3 py-3 whitespace-nowrap">
          <span
            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
              group.openCount === 0
                ? "bg-slate-800 text-slate-200"
                : "bg-amber-400/20 text-amber-300"
            }`}
          >
            {group.openCount === 0 ? "Bezahlt" : `${group.openCount} offen`}
          </span>
        </td>
        <td className="sticky right-0 bg-[#141B2B] px-3 py-3 text-right whitespace-nowrap shadow-[-8px_0_12px_-8px_rgba(0,0,0,0.65)] group-hover:bg-[#1B2438]">
          {isConfirmingGroup ? (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                disabled={isBusyGroup}
                onClick={onConfirmDeleteGroup}
                className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-500 disabled:opacity-50"
              >
                {isBusyGroup ? "Löscht…" : `Alle ${group.rows.length} löschen`}
              </button>
              <button
                type="button"
                disabled={isBusyGroup}
                onClick={onCancelDeleteGroup}
                className="rounded-lg border border-[#242E42] px-2 py-1 text-xs text-slate-300 hover:bg-[#171E2E]"
              >
                Abbruch
              </button>
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                disabled={isBusyGroup}
                onClick={onToggle}
                className="rounded-lg border border-amber-400/40 bg-amber-400/10 px-2.5 py-1 text-xs font-medium text-amber-200 transition hover:bg-amber-400/20 disabled:opacity-50"
              >
                {isExpanded ? "Einklappen" : "Details"}
              </button>
              <button
                type="button"
                disabled={isBusyGroup}
                onClick={onRequestDeleteGroup}
                aria-label={`Abrechnung ${group.baseRef} komplett löschen`}
                className="rounded-lg border border-red-500/35 px-2.5 py-1 text-xs font-medium text-red-300 transition hover:bg-red-950/60 disabled:opacity-50"
              >
                Abrechnung löschen
              </button>
            </div>
          )}
        </td>
      </tr>
      {isExpanded && group.rows.map((row) => renderChild(row))}
    </Fragment>
  );
}