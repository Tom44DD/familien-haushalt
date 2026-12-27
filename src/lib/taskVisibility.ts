import type { ChoreTask } from "@/types/household";

export function isActiveChoreTask(task: ChoreTask): boolean {
  if (task.cadence === "once" && task.status === "approved") {
    return false;
  }
  return true;
}

export function isCompletedOneTimeTask(task: ChoreTask): boolean {
  return task.cadence === "once" && task.status === "approved";
}

export function formatDueDateBadge(task: ChoreTask): string | null {
  if (task.cadence !== "once" || !task.dueDate) return null;
  const [y, m, d] = task.dueDate.split("-");
  if (!y || !m || !d) return `Deadline: ${task.dueDate}`;
  return `Deadline: ${d}.${m}.${y}`;
}