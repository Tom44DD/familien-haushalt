import { HouseholdState } from "@/types/household";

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

const ENV_EMAIL_MAP = parseEnvEmailMap();

export function mapEmailToMemberId(
  email: string | null,
  members: HouseholdState["members"]
): string | null {
  if (!email) return null;
  const normalized = email.trim().toLowerCase();

  const mapped = ENV_EMAIL_MAP[normalized];
  if (mapped && members.some((m) => m.id === mapped)) {
    return mapped;
  }

  const localPart = normalized.split("@")[0] ?? "";
  if (localPart.includes("tom") && members.some((m) => m.id === "tom")) return "tom";
  if (localPart.includes("romina") && members.some((m) => m.id === "romina")) return "romina";
  if (localPart.includes("mia") && members.some((m) => m.id === "mia")) return "mia";
  return null;
}