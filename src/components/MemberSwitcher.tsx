"use client";

import type { FamilyMember } from "@/types/household";
import { canSwitchProfiles, getVisibleMembers, type SessionContext } from "@/lib/sessionGuard";

interface MemberSwitcherProps {
  members: FamilyMember[];
  session: SessionContext;
  onSelectMember: (member: FamilyMember) => void;
  onLogout: () => void;
}

export function MemberSwitcher({
  members,
  session,
  onSelectMember,
  onLogout,
}: MemberSwitcherProps) {
  const visibleMembers = getVisibleMembers(members, session);
  const allowSwitch = canSwitchProfiles(session);
  const active = visibleMembers[0];

  if (!allowSwitch) {
    return (
      <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900 px-3 py-2">
        <div className="flex items-center gap-2.5">
          <span className="text-lg" aria-hidden="true">
            {active?.avatar ?? "🧒"}
          </span>
          <div className="leading-tight">
            <div className="text-sm font-semibold text-slate-100">
              {active?.name ?? "Mia"}
            </div>
            <div className="text-xs text-slate-400">Eigenes Profil</div>
          </div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800"
        >
          Abmelden
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {visibleMembers.map((member) => {
        const isActive = member.id === session.currentMemberId;
        return (
          <button
            key={member.id}
            type="button"
            onClick={() => onSelectMember(member)}
            className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium ${
              isActive
                ? "bg-slate-100 text-slate-950"
                : "bg-slate-800 text-slate-200 hover:bg-slate-700"
            }`}
          >
            <span>{member.avatar}</span>
            <span>{member.name}</span>
          </button>
        );
      })}
    </div>
  );
}