import type { CreateTaskInput } from "@/components/CreateTaskForm";
import type { ChoreTemplate } from "@/data/choreTemplates";
import { INITIAL_HOUSEHOLD_STATE } from "@/data/seed";
import { appendActivityLog } from "@/lib/activityLog";
import { applyDueChoreResets } from "@/lib/choreReset";
import {
  addDaysToDateKey,
  getBerlinTodayKey,
  isPauseActive,
} from "@/lib/streakPause";
import {
  getCustomIntervalSpanDays,
  isCustomTaskDueOnDateKey,
  normalizeTaskRecurrence,
  shouldIncrementTaskStreakOnApproval,
} from "@/lib/taskCadenceReset";
import type {
  Cadence,
  ChoreTask,
  HouseholdState,
  RewardType,
  StreakScheduleMode,
  TaskRecurrence,
  TaskStreakConfig,
} from "@/types/household";
import type { ActionActor } from "./redemptionActions";

type CreateTaskInputWithArea = CreateTaskInput & {
  area?: ChoreTemplate["area"] | string;
  recurrence?: TaskRecurrence;
  streak?: TaskStreakConfig;
};

type StreakConfigWithPause = TaskStreakConfig & {
  pausedUntil?: string;
};

type StateWithPause = HouseholdState & {
  streakPaused?: boolean;
  streakPausedUntil?: string;
  streakScheduleMode?: StreakScheduleMode;
};

type TaskWithSkipHistory = ChoreTask & {
  skippedDates?: string[];
  streak?: StreakConfigWithPause;
};

function normalizeDueDate(
  cadence: Cadence,
  dueDate: string | undefined
): string | undefined {
  if (cadence !== "once") return undefined;
  const trimmed = dueDate?.trim();
  if (!trimmed) return undefined;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
  return match ? match[1] : undefined;
}

function getBerlinDateKeyFromIso(nowIso: string): string {
  const parsed = new Date(nowIso);
  if (!Number.isFinite(parsed.getTime())) {
    return getBerlinTodayKey();
  }
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(parsed);
}

function normalizeStreakConfig(
  streak: TaskStreakConfig | undefined,
  fallbackTargetDays = 7
): StreakConfigWithPause {
  const s = streak as StreakConfigWithPause | undefined;
  return {
    enabled: Boolean(s?.enabled),
    count: Math.max(0, Math.round(Number(s?.count) || 0)),
    targetDays: Math.max(
      1,
      Math.round(Number(s?.targetDays) || fallbackTargetDays)
    ),
    lastApprovedDate: s?.lastApprovedDate,
    ...(s?.scheduleMode ? { scheduleMode: s.scheduleMode } : {}),
    ...(s?.paused !== undefined ? { paused: Boolean(s.paused) } : {}),
    ...(s?.pauseReason ? { pauseReason: s.pauseReason } : {}),
    ...(s?.pausedAt ? { pausedAt: s.pausedAt } : {}),
    ...(s?.pausedUntil ? { pausedUntil: s.pausedUntil } : {}),
  };
}

function enumerateDateKeysInclusive(startKey: string, endKey: string): string[] {
  if (startKey >= endKey) return [];
  const keys: string[] = [];
  let cursor = addDaysToDateKey(startKey, 1);
  let guard = 0;
  while (cursor < endKey && guard < 366) {
    keys.push(cursor);
    cursor = addDaysToDateKey(cursor, 1);
    guard += 1;
  }
  return keys;
}

function isNonWorkingDayForSchedule(
  dateKey: string,
  scheduleMode: StreakScheduleMode | undefined
): boolean {
  if (scheduleMode !== "weekdays") return false;
  const parsed = new Date(`${dateKey}T12:00:00Z`);
  if (!Number.isFinite(parsed.getTime())) return false;
  const day = parsed.getUTCDay();
  return day === 0 || day === 6;
}

function hasGapOnlyPausedOrSkippedDays(params: {
  lastApprovedDate?: string;
  today: string;
  task: TaskWithSkipHistory;
  state: StateWithPause;
}): boolean {
  const { lastApprovedDate, today, task, state } = params;
  if (!lastApprovedDate || lastApprovedDate >= today) return false;

  const gapDates = enumerateDateKeysInclusive(lastApprovedDate, today);
  if (gapDates.length === 0) return true;

  const taskStreak = task.streak;
  const effectiveScheduleMode: StreakScheduleMode =
    task.cadence === "weekdays"
      ? "weekdays"
      : taskStreak?.scheduleMode ?? state.streakScheduleMode ?? "daily";
  const skipSet = new Set<string>(
    Array.isArray(task.skippedDates) ? task.skippedDates : []
  );
  if (task.skippedDate) {
    skipSet.add(task.skippedDate);
  }

  return gapDates.every((dateKey) => {
    if (isNonWorkingDayForSchedule(dateKey, effectiveScheduleMode)) {
      return true;
    }
    if (skipSet.has(dateKey)) {
      return true;
    }
    if (isPauseActive(state.streakPaused, state.streakPausedUntil, dateKey)) {
      return true;
    }
    if (
      taskStreak?.enabled &&
      isPauseActive(taskStreak.paused, taskStreak.pausedUntil, dateKey)
    ) {
      return true;
    }
    return false;
  });
}

function hasValidCustomIntervalGap(params: {
  lastApprovedDate?: string;
  today: string;
  task: TaskWithSkipHistory;
  state: StateWithPause;
}): boolean {
  const { lastApprovedDate, today, task, state } = params;
  if (!lastApprovedDate || lastApprovedDate >= today) return false;

  const spanDays = getCustomIntervalSpanDays(task.recurrence);
  const lastMs = Date.parse(`${lastApprovedDate}T00:00:00Z`);
  const todayMs = Date.parse(`${today}T00:00:00Z`);
  if (!Number.isFinite(lastMs) || !Number.isFinite(todayMs)) return false;

  const elapsedDays = Math.floor((todayMs - lastMs) / 86_400_000);
  if (elapsedDays <= spanDays + 1) return true;

  return hasGapOnlyPausedOrSkippedDays({
    lastApprovedDate,
    today,
    task,
    state,
  });
}

export function applySkipTaskToday(
  prev: HouseholdState,
  actor: ActionActor,
  taskId: string,
  now: string
): HouseholdState {
  const target = prev.tasks.find((t) => t.id === taskId) as
    | TaskWithSkipHistory
    | undefined;
  if (
    !target ||
    (target.cadence !== "daily" &&
      target.cadence !== "weekdays" &&
      target.cadence !== "custom") ||
    target.status === "approved"
  ) {
    return prev;
  }

  const today = getBerlinDateKeyFromIso(now);
  const nextSkippedDates = Array.from(
    new Set([...(target.skippedDates ?? []), today])
  ).slice(-60);

  return {
    ...prev,
    tasks: prev.tasks.map((t) =>
      t.id === taskId
        ? {
            ...t,
            skippedDate: today,
            skippedDates: nextSkippedDates,
            status: "open" as const,
            completedById: undefined,
            updatedAt: now,
          }
        : t
    ),
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "task",
      message: `Aufgabe „${target.title}“ für heute ausgesetzt.`,
      timestamp: now,
    }),
  } as HouseholdState;
}

export function applyUnskipTaskToday(
  prev: HouseholdState,
  actor: ActionActor,
  taskId: string,
  now: string
): HouseholdState {
  const target = prev.tasks.find((t) => t.id === taskId) as
    | TaskWithSkipHistory
    | undefined;
  if (!target) return prev;

  const today = getBerlinDateKeyFromIso(now);
  const nextSkippedDates = (target.skippedDates ?? []).filter((d) => d !== today);

  return {
    ...prev,
    tasks: prev.tasks.map((t) =>
      t.id === taskId
        ? {
            ...t,
            skippedDate: undefined,
            skippedDates: nextSkippedDates,
            updatedAt: now,
          }
        : t
    ),
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "task",
      message: `Aufgabe „${target.title}“ für heute wieder aktiviert.`,
      timestamp: now,
    }),
  } as HouseholdState;
}

export function applyMarkTaskCompleted(
  prev: HouseholdState,
  actor: ActionActor,
  taskId: string,
  now: string
): HouseholdState {
  const target = prev.tasks.find((t) => t.id === taskId);
  if (!target) return prev;
  if (target.status === "pending_approval" || target.status === "approved") {
    return prev;
  }

  return {
    ...prev,
    tasks: prev.tasks.map((t) =>
      t.id === taskId
        ? {
            ...t,
            status: "pending_approval",
            completedById: actor.id,
            skippedDate: undefined,
            updatedAt: now,
          }
        : t
    ),
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "task",
      message: `${actor.name} hat „${target.title}“ als erledigt markiert.`,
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
  const target = prev.tasks.find((t) => t.id === taskId) as
    | TaskWithSkipHistory
    | undefined;
  if (!target || target.status === "approved") return prev;

  const beneficiaryId =
    target.completedById && target.completedById !== "any"
      ? target.completedById
      : target.assigneeId;

  const beneficiary = prev.members.find((m) => m.id === beneficiaryId);
  const isChildBeneficiary = beneficiary?.role === "child";

  const stateWithPause = prev as StateWithPause;
  const nowDate = new Date(now);
  const today = getBerlinDateKeyFromIso(now);
  const yesterday = addDaysToDateKey(today, -1);

  const hasStreakConfig = Boolean(target.streak?.enabled);
  const prevStreak = hasStreakConfig
    ? normalizeStreakConfig(target.streak)
    : undefined;

  let nextStreak = prevStreak;
  let didIncrementStreak = false;

  if (prevStreak) {
    const isSameDay = prevStreak.lastApprovedDate === today;

    if (isSameDay) {
      nextStreak = prevStreak;
    } else if (target.cadence === "custom") {
      const canIncrement = shouldIncrementTaskStreakOnApproval(
        target,
        today,
        nowDate,
        { allowEarlyCompletionStreak: true }
      );
      const isDueToday = isCustomTaskDueOnDateKey(target, today, nowDate);
      const hasValidGap = hasValidCustomIntervalGap({
        lastApprovedDate: prevStreak.lastApprovedDate,
        today,
        task: target,
        state: stateWithPause,
      });

      if (!canIncrement) {
        nextStreak = {
          ...prevStreak,
          lastApprovedDate: prevStreak.lastApprovedDate ?? today,
        };
      } else if (prevStreak.count > 0 && hasValidGap) {
        nextStreak = {
          ...prevStreak,
          count: prevStreak.count + 1,
          lastApprovedDate: today,
        };
        didIncrementStreak = true;
      } else if (isDueToday || prevStreak.count === 0) {
        nextStreak = {
          ...prevStreak,
          count: 1,
          lastApprovedDate: today,
        };
        didIncrementStreak = true;
      } else {
        nextStreak = {
          ...prevStreak,
          count: 1,
          lastApprovedDate: today,
        };
        didIncrementStreak = true;
      }
    } else {
      const isConsecutive =
        prevStreak.lastApprovedDate === yesterday ||
        (prevStreak.count > 0 &&
          hasGapOnlyPausedOrSkippedDays({
            lastApprovedDate: prevStreak.lastApprovedDate,
            today,
            task: target,
            state: stateWithPause,
          }));

      if (isConsecutive) {
        nextStreak = {
          ...prevStreak,
          count: prevStreak.count + 1,
          lastApprovedDate: today,
        };
        didIncrementStreak = true;
      } else {
        nextStreak = {
          ...prevStreak,
          count: 1,
          lastApprovedDate: today,
        };
        didIncrementStreak = true;
      }
    }
  }

  const nextTasks = prev.tasks.map((t) =>
    t.id === taskId
      ? {
          ...t,
          status: "approved" as const,
          approvedById: actor.id,
          skippedDate: undefined,
          updatedAt: now,
          ...(nextStreak ? { streak: nextStreak } : {}),
        }
      : t
  );

  const nextMembers = isChildBeneficiary
    ? prev.members.map((m) => {
        if (m.id !== beneficiary.id) return m;
        const addMin =
          target.rewardType === "screen_time_min" || target.rewardType === "both"
            ? target.screenTimeMin
            : 0;
        const addEur =
          target.rewardType === "money_eur" || target.rewardType === "both"
            ? target.moneyEur
            : 0;
        const nextStreakDays = nextStreak
          ? didIncrementStreak
            ? Math.max(m.streakDays, nextStreak.count)
            : m.streakDays
          : m.streakDays;

        return {
          ...m,
          screenTimeBalanceMin: m.screenTimeBalanceMin + addMin,
          moneyBalanceEur: Number((m.moneyBalanceEur + addEur).toFixed(2)),
          streakDays: nextStreakDays,
        };
      })
    : prev.members;

  const nextStreakGoals = (prev.streakGoals ?? []).map((goal) => {
    if (!nextStreak) return goal;
    const matchesTask =
      (goal.taskId && goal.taskId === taskId) ||
      goal.title.trim().toLowerCase() === target.title.trim().toLowerCase();
    if (!matchesTask) return goal;
    return {
      ...goal,
      taskId: goal.taskId ?? taskId,
    };
  });

  return {
    ...prev,
    tasks: nextTasks,
    members: nextMembers,
    streakGoals: nextStreakGoals,
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "task",
      message: `Aufgabe „${target.title}“ freigegeben${
        isChildBeneficiary ? ` (Gutschrift an ${beneficiary.name})` : ""
      }.`,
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
  const target = prev.tasks.find((t) => t.id === taskId);
  if (!target) return prev;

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
      message: `Aufgabe „${target.title}“ wieder geöffnet.`,
      timestamp: now,
    }),
  };
}

export function applyCreateTask(
  prev: HouseholdState,
  actor: ActionActor,
  input: CreateTaskInputWithArea,
  resolveTemplateArea: (inputArea?: string) => ChoreTemplate["area"],
  now: string
): HouseholdState {
  const isParentAssignee =
    input.assigneeId === "tom" || input.assigneeId === "romina";
  const screenTimeMin = isParentAssignee
    ? 0
    : Math.max(0, Math.round(Number(input.screenTimeMin) || 0));
  const moneyEur = isParentAssignee
    ? 0
    : Number(Math.max(0, Number(input.moneyEur) || 0).toFixed(2));
  const rewardType: RewardType = isParentAssignee
    ? "screen_time_min"
    : input.rewardType;
  const dueDate = normalizeDueDate(input.cadence, input.dueDate);
  const recurrence =
    input.cadence === "custom"
      ? normalizeTaskRecurrence(input.recurrence, new Date(now))
      : undefined;

  const streakConfig = input.streak?.enabled
    ? normalizeStreakConfig({
        ...input.streak,
        ...(input.cadence === "weekdays" ? { scheduleMode: "weekdays" } : {}),
      })
    : undefined;

  const newTask: ChoreTask & { streak?: TaskStreakConfig } = {
    id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: input.title.trim(),
    description: input.description.trim(),
    cadence: input.cadence,
    ...(recurrence ? { recurrence } : {}),
    ...(dueDate ? { dueDate } : {}),
    assigneeId: input.assigneeId,
    rewardType,
    screenTimeMin,
    moneyEur,
    status: "open",
    updatedAt: now,
    ...(streakConfig ? { streak: streakConfig } : {}),
  };

  const nextCustomTemplates = input.saveAsTemplate
    ? [
        {
          id: `tpl-custom-${Date.now()}`,
          title: newTask.title,
          description: newTask.description,
          area: resolveTemplateArea(input.area),
          cadence: newTask.cadence,
          ...(recurrence ? { recurrence } : {}),
          assigneeId: newTask.assigneeId,
          rewardType: newTask.rewardType,
          screenTimeMin: newTask.screenTimeMin,
          moneyEur: newTask.moneyEur,
          ...(streakConfig ? { streak: streakConfig } : {}),
        },
        ...(prev.customTemplates ?? []),
      ]
    : prev.customTemplates;

  return {
    ...prev,
    tasks: [newTask, ...prev.tasks],
    customTemplates: nextCustomTemplates,
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "task",
      message: `Neue Aufgabe „${newTask.title}“ erstellt${
        dueDate ? ` (Deadline: ${dueDate})` : ""
      }.`,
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
  const existing = prev.customTemplates ?? [];
  const exists = existing.some((t) => t.id === template.id);
  const nextTemplates = exists
    ? existing.map((t) => (t.id === template.id ? template : t))
    : [template, ...existing];

  const nextHidden = (prev.hiddenTemplateIds ?? []).filter(
    (id) => id !== template.id
  );
  const nextDeleted = (prev.deletedTemplateIds ?? []).filter(
    (id) => id !== template.id
  );

  return {
    ...prev,
    customTemplates: nextTemplates,
    hiddenTemplateIds: nextHidden,
    deletedTemplateIds: nextDeleted,
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "system",
      message: exists
        ? `Vorlage „${template.title}“ aktualisiert.`
        : `Eigene Vorlage „${template.title}“ gespeichert.`,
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
  const existing = prev.customTemplates ?? [];
  const target = existing.find((t) => t.id === templateId);

  return {
    ...prev,
    customTemplates: existing.filter((t) => t.id !== templateId),
    hiddenTemplateIds: (prev.hiddenTemplateIds ?? []).filter(
      (id) => id !== templateId
    ),
    deletedTemplateIds: Array.from(
      new Set([...(prev.deletedTemplateIds ?? []), templateId])
    ),
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "system",
      message: `Vorlage „${target?.title ?? templateId}“ gelöscht.`,
      timestamp: now,
    }),
  };
}

export function applyDeleteCatalogTemplate(
  prev: HouseholdState,
  actor: ActionActor,
  templateId: string,
  now: string
): HouseholdState {
  const existingCustom = prev.customTemplates ?? [];
  const target = existingCustom.find((t) => t.id === templateId);

  return {
    ...prev,
    customTemplates: existingCustom.filter((t) => t.id !== templateId),
    hiddenTemplateIds: (prev.hiddenTemplateIds ?? []).filter(
      (id) => id !== templateId
    ),
    deletedTemplateIds: Array.from(
      new Set([...(prev.deletedTemplateIds ?? []), templateId])
    ),
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "system",
      message: `Katalog-Vorlage „${target?.title ?? templateId}“ dauerhaft gelöscht.`,
      timestamp: now,
    }),
  };
}

export function applyHideTemplate(
  prev: HouseholdState,
  actor: ActionActor,
  templateId: string,
  now: string
): HouseholdState {
  return applyDeleteCatalogTemplate(prev, actor, templateId, now);
}

export function applyUpdateTask(
  prev: HouseholdState,
  actor: ActionActor,
  taskId: string,
  patch: {
    title: string;
    description: string;
    cadence: Cadence;
    recurrence?: TaskRecurrence;
    dueDate?: string;
    assigneeId: string;
    rewardType: RewardType;
    screenTimeMin: number;
    moneyEur: number;
    streak?: TaskStreakConfig;
  },
  now: string
): HouseholdState {
  const isParentAssignee =
    patch.assigneeId === "tom" || patch.assigneeId === "romina";
  const screenTimeMin = isParentAssignee
    ? 0
    : Math.max(0, Math.round(Number(patch.screenTimeMin) || 0));
  const moneyEur = isParentAssignee
    ? 0
    : Number(Math.max(0, Number(patch.moneyEur) || 0).toFixed(2));
  const rewardType: RewardType = isParentAssignee
    ? "screen_time_min"
    : patch.rewardType;
  const dueDate = normalizeDueDate(patch.cadence, patch.dueDate);
  const recurrence =
    patch.cadence === "custom"
      ? normalizeTaskRecurrence(patch.recurrence, new Date(now))
      : undefined;

  return {
    ...prev,
    tasks: prev.tasks.map((t) => {
      if (t.id !== taskId) return t;
      const effectiveScheduleMode =
        patch.cadence === "weekdays"
          ? "weekdays"
          : patch.streak?.scheduleMode ?? t.streak?.scheduleMode;

      return {
        ...t,
        title: patch.title.trim(),
        description: patch.description.trim(),
        cadence: patch.cadence,
        recurrence,
        dueDate,
        assigneeId: patch.assigneeId,
        rewardType,
        screenTimeMin,
        moneyEur,
        updatedAt: now,
        ...(patch.streak !== undefined
          ? {
              streak: patch.streak.enabled
                ? normalizeStreakConfig({
                    ...patch.streak,
                    ...(effectiveScheduleMode
                      ? { scheduleMode: effectiveScheduleMode }
                      : {}),
                  })
                : {
                    enabled: false,
                    count: 0,
                    targetDays: patch.streak.targetDays || 7,
                    ...(effectiveScheduleMode
                      ? { scheduleMode: effectiveScheduleMode }
                      : {}),
                  },
            }
          : {}),
      };
    }),
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "task",
      message: `Aufgabe „${patch.title.trim()}“ bearbeitet${
        dueDate ? ` (Deadline: ${dueDate})` : ""
      }.`,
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
  const target = prev.tasks.find((t) => t.id === taskId);

  return {
    ...prev,
    tasks: prev.tasks.filter((t) => t.id !== taskId),
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "task",
      message: `Aufgabe „${target?.title ?? taskId}“ gelöscht.`,
      timestamp: now,
    }),
  };
}

export function applyManualReset(
  prev: HouseholdState,
  actor: ActionActor,
  onResetNotice: (message: string | null) => void
): HouseholdState {
  const now = new Date();
  const todayKey = getBerlinTodayKey();
  const stateWithPause = prev as StateWithPause;
  const globalPaused = isPauseActive(
    Boolean(stateWithPause.streakPaused),
    stateWithPause.streakPausedUntil,
    todayKey
  );

  const { tasks, resetCount } = applyDueChoreResets(prev.tasks, now, {
    globalPaused,
    globalScheduleMode: stateWithPause.streakScheduleMode ?? "daily",
  });
  if (resetCount === 0) {
    onResetNotice("Keine fälligen wiederkehrenden Resets gefunden.");
    return prev;
  }

  onResetNotice(
    `${resetCount} wiederkehrende Aufgabe(n) automatisch zurückgesetzt.`
  );
  return {
    ...prev,
    tasks,
    activityLog: appendActivityLog(prev.activityLog, {
      actorId: actor.id,
      actorName: actor.name,
      category: "system",
      message: `${resetCount} wiederkehrende Aufgabe(n) manuell zurückgesetzt.`,
      timestamp: now.toISOString(),
    }),
  };
}

export function createSeedResetState(): HouseholdState {
  return {
    ...INITIAL_HOUSEHOLD_STATE,
    customTemplates: [],
    customRewardCatalog: [],
    hiddenDefaultRewardIds: [],
    hiddenTemplateIds: [],
    deletedTemplateIds: [],
    wishGoals: [],
    wishGoal: null,
    streakGoals: [],
  };
}