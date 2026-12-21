import { adjustCost, initialProfile } from "./energy";
import { parseRhythm, settleTaskEnergy } from "./energy-log";
import type { PrismaClient } from "@prisma/client";
import type {
  TaskCreateInput,
  TaskUpdateInput,
} from "@lifeos/contracts/tasks";
import { grantRewardInTransaction } from "./rewards";

const TASK_INCLUDE = {
  area: true,
  project: true,
  milestone: { select: { id: true, title: true } },
} as const;

export class TaskNotFoundError extends Error {}
export class TaskAlreadyCompleteError extends Error {}
export class TaskLinkError extends Error {}
export class TaskCompletionRequiredError extends Error {}

export async function listTasks(
  db: PrismaClient,
  userId: string,
  filters: {
    status?: string;
    projectId?: string;
    milestoneId?: string;
    limit?: number;
  },
) {
  return db.task.findMany({
    where: {
      userId,
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.projectId ? { projectId: filters.projectId } : {}),
      ...(filters.milestoneId ? { milestoneId: filters.milestoneId } : {}),
    },
    include: TASK_INCLUDE,
    orderBy: [
      { status: "asc" },
      { boardPosition: "asc" },
      { dueDate: "asc" },
      { priority: "asc" },
      { createdAt: "desc" },
    ],
    ...(filters.limit ? { take: filters.limit } : {}),
  });
}

export async function createTask(
  db: PrismaClient,
  userId: string,
  data: TaskCreateInput,
) {
  const [links, user] = await Promise.all([
    resolveTaskLinks(db, userId, data),
    db.user.findUniqueOrThrow({ where: { id: userId }, select: { energyChronotypeJson: true } }),
  ]);
  const profile = initialProfile(data.title, links.attributeKey);
  const factor = parseRhythm(user.energyChronotypeJson).costs[links.areaId || profile.energyCategory];

  return db.task.create({
    data: {
      userId,
      ...adjustCost(profile, factor),
      title: data.title,
      notes: data.notes ?? null,
      areaId: links.areaId,
      projectId: links.projectId,
      milestoneId: links.milestoneId,
      priority: data.priority ?? 2,
      dueDate: data.dueDate ? new Date(data.dueDate) : null,
      ...data.schedule,
      xpReward: data.xpReward ?? 10,
      goldReward: data.goldReward ?? 5,
    },
    include: TASK_INCLUDE,
  });
}

export async function updateTask(
  db: PrismaClient,
  userId: string,
  taskId: string,
  data: TaskUpdateInput,
) {
  const existing = await db.task.findFirst({ where: { id: taskId, userId } });
  if (!existing) throw new TaskNotFoundError("Task not found");
  if (data.status === "DONE" && existing.status !== "DONE") {
    throw new TaskCompletionRequiredError("Use the task completion endpoint to finish a task");
  }
  const links = await resolveTaskLinks(db, userId, data, existing);

  if (data.schedule && "routineId" in data.schedule) {
    const routine = await db.routine.findFirst({
      where: { id: data.schedule.routineId, userId, archived: false }, select: { id: true },
    });
    if (!routine) throw new TaskLinkError("未找到可用日程");
  }
  return db.task.update({
    where: { id: taskId },
    data: {
      title: data.title,
      notes: data.notes,
      ...(data.schedule !== undefined && {
        routineId: null, scheduledDate: null, scheduledStart: null, scheduledEnd: null, ...data.schedule,
      }),
      ...(data.energy && { ...data.energy, energySource: "user" }),
      areaId: links.areaId,
      projectId: links.projectId,
      milestoneId: links.milestoneId,
      priority: data.priority,
      dueDate: data.dueDate
        ? new Date(data.dueDate)
        : data.dueDate === null
          ? null
          : undefined,
      status: data.status,
      completedAt:
        data.status && data.status !== "DONE" ? null : undefined,
      xpReward: data.xpReward,
      goldReward: data.goldReward,
    },
    include: TASK_INCLUDE,
  });
}

export async function deleteTask(
  db: PrismaClient,
  userId: string,
  taskId: string,
) {
  const deleted = await db.task.deleteMany({ where: { id: taskId, userId } });
  if (deleted.count === 0) throw new TaskNotFoundError("Task not found");
}

export async function completeTask(
  db: PrismaClient,
  userId: string,
  taskId: string,
) {
  return db.$transaction(async (tx) => {
    const task = await tx.task.findFirst({ where: { id: taskId, userId } });
    if (!task) throw new TaskNotFoundError("Task not found");

    const completedAt = new Date();
    const transitioned = await tx.task.updateMany({
      where: { id: taskId, userId, status: { not: "DONE" } },
      data: { status: "DONE", completedAt },
    });
    if (transitioned.count === 0) {
      throw new TaskAlreadyCompleteError("Task is already complete");
    }

    const rewardClaim = await tx.task.updateMany({
      where: { id: taskId, userId, rewardClaimedAt: null },
      data: { rewardClaimedAt: completedAt },
    });
    const reward = rewardClaim.count === 1
      ? await grantRewardInTransaction(tx, {
          userId,
          xp: task.xpReward,
          gold: task.goldReward,
          source: "task",
          sourceId: task.id,
          areaId: task.areaId,
        })
      : { xpGranted: 0, goldGranted: 0, gemsGranted: 0, fateGranted: 0, areaKey: null, currency: null };
    const updated = await tx.task.findUniqueOrThrow({
      where: { id: taskId },
      include: TASK_INCLUDE,
    });

    const energy = await settleTaskEnergy(tx, userId, taskId);
    return { task: updated, reward, energy };
  });
}

async function resolveTaskLinks(
  db: PrismaClient,
  userId: string,
  data: Pick<TaskCreateInput, "areaId" | "projectId" | "milestoneId">,
  existing?: { areaId: string | null; projectId: string | null; milestoneId: string | null },
) {
  const hasAreaId = Object.prototype.hasOwnProperty.call(data, "areaId");
  const hasProjectId = Object.prototype.hasOwnProperty.call(data, "projectId");
  const hasMilestoneId = Object.prototype.hasOwnProperty.call(data, "milestoneId");
  const areaId = hasAreaId ? data.areaId ?? null : existing?.areaId ?? null;
  let projectId = hasProjectId
    ? data.projectId ?? null
    : existing?.projectId ?? null;
  let milestoneId = hasMilestoneId
    ? data.milestoneId ?? null
    : existing?.milestoneId ?? null;
  const projectChanged = Boolean(
    existing && hasProjectId && projectId !== existing.projectId,
  );
  if (projectChanged && !hasMilestoneId) {
    milestoneId = null;
  }

  const shouldValidateProject = !existing || hasProjectId || hasMilestoneId;
  const [area, project, milestone] = await Promise.all([
    hasAreaId && areaId
      ? db.area.findFirst({
          where: { id: areaId, userId, archived: false },
          select: { id: true, attributeKey: true },
        })
      : Promise.resolve({ id: "none" }),
    shouldValidateProject && projectId
      ? db.project.findFirst({
          where: { id: projectId, userId, status: { not: "archived" } },
          select: { id: true },
        })
      : Promise.resolve({ id: "none" }),
    shouldValidateProject && milestoneId
      ? db.milestone.findFirst({
          where: { id: milestoneId, userId },
          select: { id: true, projectId: true },
        })
      : Promise.resolve({ id: "none", projectId: null }),
  ]);

  if (hasAreaId && areaId && !area) {
    throw new TaskLinkError("Area not found or not yours");
  }
  if (projectId && !project) {
    throw new TaskLinkError("Project not found or not yours");
  }
  if (milestoneId && !milestone) {
    throw new TaskLinkError("Milestone not found or not yours");
  }

  if (
    shouldValidateProject &&
    milestoneId &&
    milestone &&
    "projectId" in milestone
  ) {
    if (!hasProjectId && (hasMilestoneId || !existing)) {
      projectId = milestone.projectId;
    }
    if (projectId !== milestone.projectId) {
      throw new TaskLinkError("Milestone must belong to the task's project");
    }
  }

  return {
    attributeKey: area && "attributeKey" in area ? area.attributeKey : undefined,
    areaId: !existing || hasAreaId ? areaId : undefined,
    projectId: !existing || hasProjectId || hasMilestoneId ? projectId : undefined,
    milestoneId:
      !existing || hasMilestoneId || projectChanged ? milestoneId : undefined,
  };
}
