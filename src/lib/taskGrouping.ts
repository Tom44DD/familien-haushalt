import type { Cadence, ChoreTask } from "@/types/household";

export type CadenceGroup = {
  cadence: Cadence;
  label: string;
  tasks: ChoreTask[];
};

const CADENCE_ORDER: Array<{ cadence: Cadence; label: string }> = [
  { cadence: "daily", label: "Täglich" },
  { cadence: "weekly", label: "Wöchentlich" },
  { cadence: "monthly", label: "Monatlich" },
  { cadence: "once", label: "Einmalig" },
];

export function groupTasksByCadence(tasks: ChoreTask[]): CadenceGroup[] {
  const buckets = new Map<Cadence, ChoreTask[]>([
    ["daily", []],
    ["weekly", []],
    ["monthly", []],
    ["once", []],
  ]);

  for (const task of tasks) {
    const bucket = buckets.get(task.cadence);
    if (bucket) {
      bucket.push(task);
    } else {
      buckets.get("once")?.push(task);
    }
  }

  return CADENCE_ORDER
    .map(({ cadence, label }) => ({
      cadence,
      label,
      tasks: buckets.get(cadence) ?? [],
    }))
    .filter((group) => group.tasks.length > 0);
}