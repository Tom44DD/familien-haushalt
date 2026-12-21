import { HouseholdState } from "@/types/household";

const DEFAULT_PSEUDO_DOMAIN = "haushalt.local";

function parseEnvEmailMap(): Record<string, string> {
  const raw = process.env.NEXT_PUBLIC_HOUSEHOLD_EMAIL_MAP ?? "";
  const map: Record<string, string> = {};

  for (const entry of raw.split(",")) {
    const [email, memberId] = entry.split(":").map((part) => part.trim().toLowerCase());
    if (email && memberId) {
      map[email] = memberId;
    }
  }

  return map;
}

export function resolveLoginIdentifierToEmail(identifier: string): string {
  const cleaned = identifier.trim().toLowerCase();
  if (!cleaned) return "";
  if (cleaned.includes("@")) return cleaned;

  const envMap = parseEnvEmailMap();
  for (const [email, memberId] of Object.entries(envMap)) {
    if (memberId === cleaned) {
      return email;
    }
  }

  return `${cleaned}@${DEFAULT_PSEUDO_DOMAIN}`;
}

export function mapEmailToMemberId(
  email: string | null,
  members: HouseholdState["members"]
): string | null {
  if (!email) return null;
  const normalized = email.trim().toLowerCase();

  const envMap = parseEnvEmailMap();
  const mapped = envMap[normalized];
  if (mapped && members.some((m) => m.id === mapped)) {
    return mapped;
  }

  const localPart = normalized.split("@")[0] ?? "";
  if (localPart === "tom" || localPart.includes("tom")) {
    return members.some((m) => m.id === "tom") ? "tom" : null;
  }
  if (localPart === "romina" || localPart.includes("romina")) {
    return members.some((m) => m.id === "romina") ? "romina" : null;
  }
  if (localPart === "mia" || localPart.includes("mia")) {
    return members.some((m) => m.id === "mia") ? "mia" : null;
  }

  return null;
}