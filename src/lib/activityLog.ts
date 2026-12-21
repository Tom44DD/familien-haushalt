import { ActivityCategory, ActivityLogEntry } from "@/types/household";

const MAX_LOG_ENTRIES = 50;

export function appendActivityLog(
  existing: ActivityLogEntry[] | undefined,
  entry: {
    actorId: string;
    actorName: string;
    category: ActivityCategory;
    message: string;
    timestamp?: string;
  }
): ActivityLogEntry[] {
  const next: ActivityLogEntry = {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: entry.timestamp ?? new Date().toISOString(),
    actorId: entry.actorId,
    actorName: entry.actorName,
    category: entry.category,
    message: entry.message,
  };

  return [next, ...(existing ?? [])].slice(0, MAX_LOG_ENTRIES);
}