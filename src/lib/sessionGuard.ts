import type { FamilyMember, HouseholdState, Role } from "@/types/household";

export interface SessionContext {
  currentMemberId: string | null;
  role: Role | null;
  /** Wenn true (z. B. Kind-Login), keine Profilauswahl oder Eltern-PIN anzeigen */
  lockedToSelf: boolean;
  /** Serverseitig verifizierte Auth-UUID (nicht aus Client-State übernehmen) */
  authUserId?: string | null;
  /** Serverseitig verifizierte echte E-Mail-Adresse aus der Auth-Session */
  authEmail?: string | null;
}

export function getVisibleMembers(
  members: FamilyMember[],
  session: SessionContext
): FamilyMember[] {
  if (!session.currentMemberId) return members;

  if (session.role === "child" || session.lockedToSelf) {
    return members.filter((m) => m.id === session.currentMemberId);
  }

  return members;
}

export function canSwitchProfiles(session: SessionContext): boolean {
  return session.role === "parent" && !session.lockedToSelf;
}

export function canAccessImmo(
  session: SessionContext,
  immoOwnerUserId?: string | null,
  immoOwnerEmail?: string | null
): boolean {
  if (session.role !== "parent" || session.lockedToSelf) return false;
  if (!session.authUserId || !immoOwnerUserId) return false;
  if (!session.authEmail || !immoOwnerEmail) return false;

  const normalizedSessionEmail = session.authEmail.trim().toLowerCase();
  const normalizedOwnerEmail = immoOwnerEmail.trim().toLowerCase();

  if (
    normalizedSessionEmail.endsWith(".local") ||
    normalizedSessionEmail.includes("example.invalid")
  ) {
    return false;
  }

  return (
    session.authUserId.toLowerCase() === immoOwnerUserId.toLowerCase() &&
    normalizedSessionEmail === normalizedOwnerEmail
  );
}

export function filterStateForMember(
  state: HouseholdState,
  session: SessionContext
): HouseholdState {
  if (session.role !== "child" || !session.currentMemberId) {
    return state;
  }

  const memberId = session.currentMemberId;

  return {
    ...state,
    members: state.members.filter((m) => m.id === memberId),
    tasks: state.tasks.filter(
      (t) => t.assigneeId === memberId || t.assigneeId === "any"
    ),
    redemptions: state.redemptions.filter((r) => r.memberId === memberId),
  };
}