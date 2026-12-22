import type { FamilyMember, HouseholdState, Role } from "@/types/household";

export interface SessionContext {
  currentMemberId: string | null;
  role: Role | null;
  /** Wenn true (z. B. Kind-Login), keine Profilauswahl oder Eltern-PIN anzeigen */
  lockedToSelf: boolean;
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