import type { Role } from "@/types/household";

export interface AuthSession {
  userId: string;
  email?: string | null;
  memberId: string;
  role: Role;
}

export function isChildSession(session: AuthSession | null): boolean {
  return session?.role === "child";
}

export function isImmoOwnerSession(session: AuthSession | null): boolean {
  if (!session || session.role === "child") return false;

  const ownerUserId = process.env.IMMO_OWNER_USER_ID?.trim().toLowerCase();
  const ownerEmail = process.env.IMMO_OWNER_EMAIL?.trim().toLowerCase();
  const sessionUserId = session.userId?.trim().toLowerCase();
  const sessionEmail = session.email?.trim().toLowerCase();

  if (!ownerUserId || !ownerEmail || !sessionUserId || !sessionEmail) {
    return false;
  }

  if (
    sessionEmail.endsWith(".local") ||
    sessionEmail.endsWith(".invalid") ||
    sessionEmail.includes("example.invalid") ||
    sessionEmail.endsWith("@example.com")
  ) {
    return false;
  }

  return sessionUserId === ownerUserId && sessionEmail === ownerEmail;
}