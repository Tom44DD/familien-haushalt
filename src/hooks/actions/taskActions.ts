import type { CreateTaskInput } from "@/components/CreateTaskForm";
import type { ChoreTemplate } from "@/data/choreTemplates";
import { appendActivityLog } from "@/lib/activityLog";
import { applyDueChoreResets } from "@/lib/choreReset";
import type {
  Cadence,
  ChoreTask,
  FamilyMember,
  HouseholdState,
  RewardType,
  TaskStreakConfig,
} from "@/types/household";
import type { ActionActor } from "./redemptionActions";

function computeMemberStreakDays(
  tasks: ChoreTask[],
  memberId: string,
  fallbackCount: number
): number {
  const maxTaskStreak = tasks.reduce((max, t) => {
    if (!t.streak?.enabled) return max;
    if (t.assigneeId !== "any" && t.assigneeId !== memberId) return max;
    return Math.max(max, t.streak.count ?? 0);
  }, 0);
  return Math.max(maxTaskStreak, fallbackCount);
}

function normalizeRewardForAssignee(
  members: FamilyMember[],
  assigneeId: string,
  rewardType: RewardType,
  screenTimeMin: number,
  moneyEur: number
): { rewardType: RewardType; screenTimeMin: number; moneyEur: number } {
  const assignee =
    assigneeId === "any" ? undefined : members.find((m) => m.id === assigneeId);
  if (assignee?.role === "parent") {
    return { rewardType: "screen_time_min", screenTimeMin: 0, moneyEur: 0 };
  }
  return { rewardType, screenTimeMin, moneyEur };
}

export function applyMarkTaskCompleted(
  prev: HouseholdState,
  actor: ActionActor,
  taskId: string,
  now: string
): HouseholdState {
  const task = prev.tasks.find((t) => t.id === taskId);
  if (!task) return prev;

  return {
    ...prev,
    tasks: prev.tasks.map((t) =>
      t.id === taskId
        ? {
            ...t,
            status: "pending_approval",
            completedById: actor.id,
            updatedAt: now,
          }
        : t
    ),
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "task",
      message: `Aufgabe „${task.title}“ als erledigt gemeldet.`,
      timestamp: now,
    }),
  };
}

export function applyApproveTask(
  prev: HouseholdState,
  actor: ActionActor,
  taskId: string,
  now: string
): HouseholdState {
  const task = prev.tasks.find((t) => t.id === taskId);
  if (!task || task.status === "approved") return prev;

  const todayKey = now.slice(0, 10);
  const childMember = prev.members.find((m) => m.role === "child");

  const candidateId =
    task.completedById ??
    (task.assigneeId && task.assigneeId !== "any"
      ? task.assigneeId
      : childMember?.id);

  const rawBeneficiary = prev.members.find((m) => m.id === candidateId);
  const rewardRecipient =
    rawBeneficiary?.role === "child" ? rawBeneficiary : null;

  const streakCounted =
    Boolean(task.streak?.enabled) && task.streak?.lastApprovedDate !== todayKey;

  const nextStreak: TaskStreakConfig | undefined = task.streak?.enabled
    ? {
        ...task.streak,
        count:
          rewardRecipient && streakCounted
            ? (task.streak.count ?? 0) + 1
            : task.streak.count ?? 0,
        lastApprovedDate: rewardRecipient
          ? todayKey
          : task.streak.lastApprovedDate,
      }
    : task.streak;

  const nextTasks = prev.tasks.map((t) =>
    t.id === taskId
      ? {
          ...t,
          status: "approved" as const,
          approvedById: actor.id,
          updatedAt: now,
          ...(nextStreak ? { streak: nextStreak } : {}),
        }
      : t
  );

  const addMin =
    task.rewardType === "screen_time_min" || task.rewardType === "both"
      ? Number(task.screenTimeMin) || 0
      : 0;
  const addEur =
    task.rewardType === "money_eur" || task.rewardType === "both"
      ? Number(task.moneyEur) || 0
      : 0;

  return {
    ...prev,
    members: prev.members.map((m) => {
      if (m.role === "parent") {
        return {
          ...m,
          screenTimeBalanceMin: 0,
          moneyBalanceEur: 0,
          streakDays: 0,
        };
      }
      if (!rewardRecipient || m.id !== rewardRecipient.id) return m;

      const nextMemberStreak = computeMemberStreakDays(
        nextTasks,
        m.id,
        streakCounted ? m.streakDays + 1 : m.streakDays
      );

      return {
        ...m,
        screenTimeBalanceMin: (Number(m.screenTimeBalanceMin) || 0) + addMin,
        moneyBalanceEur: Number(
          ((Number(m.moneyBalanceEur) || 0) + addEur).toFixed(2)
        ),
        streakDays: nextMemberStreak,
      };
    }),
    tasks: nextTasks,
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "task",
      message: rewardRecipient
        ? `Aufgabe „${task.title}“ freigegeben (+${addMin} Min., +${addEur.toFixed(2).replace(".", ",")} € an ${rewardRecipient.name}).`
        : `Aufgabe „${task.title}“ als erledigt freigegeben (ohne Guthaben).`,
      timestamp: now,
    }),
  };
}

export function applyReopenTask(
  prev: HouseholdState,
  actor: ActionActor,
  taskId: string,
  now: string
): HouseholdState {
  const task = prev.tasks.find((t) => t.id === taskId);
  if (!task) return prev;

  return {
    ...prev,
    tasks: prev.tasks.map((t) =>
      t.id === taskId
        ? {
            ...t,
            status: "open",
            completedById: undefined,
            approvedById: undefined,
            updatedAt: now,
          }
        : t
    ),
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "task",
      message: `Aufgabe „${task.title}“ neu geöffnet.`,
      timestamp: now,
    }),
  };
}

export function applyCreateTask(
  prev: HouseholdState,
  actor: ActionActor,
  input: CreateTaskInput & { streak?: TaskStreakConfig },
  resolveTemplateArea: (inputArea?: string) => ChoreTemplate["area"],
  now: string
): HouseholdState {
  const normalized = normalizeRewardForAssignee(
    prev.members,
    input.assigneeId,
    input.rewardType,
    input.screenTimeMin,
    input.moneyEur
  );

  const newTask: ChoreTask = {
    id: `t-${Date.now()}`,
    title: input.title,
    description: input.description,
    cadence: input.cadence,
    assigneeId: input.assigneeId,
    rewardType: normalized.rewardType,
    screenTimeMin: normalized.screenTimeMin,
    moneyEur: normalized.moneyEur,
    status: "open",
    updatedAt: now,
    ...(input.streak?.enabled
      ? {
          streak: {
            enabled: true,
            count: Math.max(0, Math.round(input.streak.count ?? 0)),
            targetDays: Math.max(1, Math.round(input.streak.targetDays ?? 7)),
            lastApprovedDate: input.streak.lastApprovedDate,
          },
        }
      : {}),
  };

  const nextTemplate: ChoreTemplate | null = input.saveAsTemplate
    ? {
        id: `tpl-${Date.now()}`,
        title: input.title,
        description: input.description,
        area: resolveTemplateArea(input.templateArea),
        cadence: input.cadence,
        assigneeId: input.assigneeId,
        rewardType: normalized.rewardType,
        screenTimeMin: normalized.screenTimeMin,
        moneyEur: normalized.moneyEur,
      }
    : null;

  return {
    ...prev,
    tasks: [newTask, ...prev.tasks],
    customTemplates: nextTemplate
      ? [nextTemplate, ...(prev.customTemplates ?? [])]
      : prev.customTemplates ?? [],
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "task",
      message: nextTemplate
        ? `Aufgabe „${newTask.title}“ angelegt und als Vorlage gespeichert.`
        : `Aufgabe „${newTask.title}“ angelegt.`,
      timestamp: now,
    }),
  };
}

export function applySaveCustomTemplate(
  prev: HouseholdState,
  actor: ActionActor,
  template: ChoreTemplate,
  now: string
): HouseholdState {
  const normalizedReward = normalizeRewardForAssignee(
    prev.members,
    template.assigneeId,
    template.rewardType,
    template.screenTimeMin,
    template.moneyEur
  );

  const normalizedTemplate: ChoreTemplate = {
    ...template,
    ...normalizedReward,
  };

  const existing = prev.customTemplates ?? [];
  const exists = existing.some((t) => t.id === normalizedTemplate.id);
  const nextTemplates = exists
    ? existing.map((t) =>
        t.id === normalizedTemplate.id ? normalizedTemplate : t
      )
    : [normalizedTemplate, ...existing];

  return {
    ...prev,
    customTemplates: nextTemplates,
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "task",
      message: exists
        ? `Vorlage „${normalizedTemplate.title}“ aktualisiert.`
        : `Eigene Vorlage „${normalizedTemplate.title}“ gespeichert.`,
      timestamp: now,
    }),
  };
}

export function applyDeleteCustomTemplate(
  prev: HouseholdState,
  actor: ActionActor,
  templateId: string,
  now: string
): HouseholdState {
  const target = (prev.customTemplates ?? []).find((t) => t.id === templateId);

  return {
    ...prev,
    customTemplates: (prev.customTemplates ?? []).filter(
      (t) => t.id !== templateId
    ),
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "task",
      message: `Eigene Vorlage „${target?.title ?? templateId}“ entfernt.`,
      timestamp: now,
    }),
  };
}

export function applyUpdateTask(
  prev: HouseholdState,
  actor: ActionActor,
  taskId: string,
  patch: {
    title: string;
    description: string;
    cadence: Cadence;
    assigneeId: string;
    rewardType: RewardType;
    screenTimeMin: number;
    moneyEur: number;
    streak?: TaskStreakConfig;
  },
  now: string
): HouseholdState {
  const normalizedReward = normalizeRewardForAssignee(
    prev.members,
    patch.assigneeId,
    patch.rewardType,
    patch.screenTimeMin,
    patch.moneyEur
  );
  const normalizedPatch = { ...patch, ...normalizedReward };

  return {
    ...prev,
    tasks: prev.tasks.map((t) =>
      t.id === taskId ? { ...t, ...normalizedPatch, updatedAt: now } : t
    ),
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "task",
      message: `Aufgabe „${normalizedPatch.title}“ bearbeitet.`,
      timestamp: now,
    }),
  };
}

export function applyDeleteTask(
  prev: HouseholdState,
  actor: ActionActor,
  taskId: string,
  now: string
): HouseholdState {
  const task = prev.tasks.find((t) => t.id === taskId);

  return {
    ...prev,
    tasks: prev.tasks.filter((t) => t.id !== taskId),
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "task",
      message: `Aufgabe „${task?.title ?? taskId}“ gelöscht.`,
      timestamp: now,
    }),
  };
}

export function applyManualReset(
  prev: HouseholdState,
  actor: ActionActor,
  onResetNotice: (message: string | null) => void
): HouseholdState {
  const { tasks: nextTasks, resetCount } = applyDueChoreResets(prev.tasks);
  onResetNotice(
    resetCount > 0
      ? `${resetCount} wiederkehrende Aufgabe(n) zurückgesetzt.`
      : "Keine fälligen Resets vorhanden."
  );
  if (resetCount === 0) return prev;

  return {
    ...prev,
    tasks: nextTasks,
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "system",
      message: `Manueller Reset: ${resetCount} Aufgabe(n) zurückgesetzt.`,
    }),
  };
}