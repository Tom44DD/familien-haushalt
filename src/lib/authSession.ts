import type { Role } from "@/types/household";

export interface AuthSession {
  userId: string;
  memberId: string;
  role: Role;
}

export function isChildSession(session: AuthSession | null): boolean {
  return session?.role === "child";
}