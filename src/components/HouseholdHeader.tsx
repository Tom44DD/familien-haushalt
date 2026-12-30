"use client";

import Link from "next/link";
import type { SyncStatus } from "@/hooks/useHouseholdSync";
import { HouseholdMember } from "@/types/household";

type HouseholdHeaderProps = {
  members: HouseholdMember[];
  activeUserId: string;
  parentUnlocked: boolean;
  lockProfileSwitcher?: boolean;
  showSignOut: boolean;
  syncStatus: SyncStatus;
  syncError: string;
  onSelectMember: (memberId: string) => void;
  onLockParent: () => void;
  onSignOut: () => void;
};

export function HouseholdHeader({
  members,
  activeUserId,
  parentUnlocked,
  lockProfileSwitcher = false,
  showSignOut,
  syncStatus,
  syncError,
  onSelectMember,
  onLockParent,
  onSignOut,
}: HouseholdHeaderProps) {
  const activeMember =
    members.find((m) => m.id === activeUserId) ?? members[0] ?? null;
  const showImmoLink =
    activeMember?.name === "Tom" &&
    (parentUnlocked || lockProfileSwitcher);

  return (
    <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
      <div>
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold tracking-tight">Familien-Haushalt</h1>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
              syncStatus === "live"
                ? "bg-emerald-500/20 text-emerald-300"
                : syncStatus === "syncing"
                ? "bg-amber-400/20 text-amber-200"
                : syncStatus === "error"
                ? "bg-rose-500/20 text-rose-300"
                : "bg-slate-800 text-slate-300"
            }`}
          >
            {syncStatus === "live"
              ? "Cloud Live"
              : syncStatus === "syncing"
              ? "Synchronisiert..."
              : syncStatus === "error"
              ? "Sync-Fehler"
              : "Nur lokal"}
          </span>
        </div>
        <p className="text-sm text-slate-400">
          Wochen- &amp; Monatsplan, Aufgaben-Freigabe und Bonus-Konto
        </p>
        {syncError && <p className="text-xs text-rose-400">{syncError}</p>}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {lockProfileSwitcher ? (
          activeMember && (
            <div className="rounded-lg bg-emerald-500/15 px-3 py-2 text-sm font-medium text-emerald-200 ring-1 ring-emerald-500/30">
              {activeMember.avatar} {activeMember.name}
            </div>
          )
        ) : (
          <>
            {members.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectMember(m.id)}
                className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
                  activeUserId === m.id
                    ? "bg-emerald-500 text-slate-950"
                    : "bg-slate-900 text-slate-300 hover:bg-slate-800"
                }`}
              >
                {m.avatar} {m.name}
                {m.role === "parent" && !parentUnlocked ? " 🔒" : ""}
              </button>
            ))}
            {parentUnlocked && (
              <button
                type="button"
                onClick={onLockParent}
                className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800"
              >
                Eltern sperren
              </button>
            )}
          </>
        )}
        {showImmoLink && (
          <Link
            href="/immobilien/auswertung"
            className="rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-xs font-medium text-amber-200 transition hover:bg-amber-400/20"
          >
            Immobilien WE 14
          </Link>
        )}
        {showSignOut && (
          <button
            type="button"
            onClick={onSignOut}
            className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800"
          >
            Abmelden
          </button>
        )}
      </div>
    </header>
  );
}