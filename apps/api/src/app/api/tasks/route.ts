import { after } from "next/server";
import { analyzeEnergy } from "@/lib/energy-server";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/user";
import { TaskCreateSchema } from "@/lib/validators";
import { createTask, listTasks, TaskLinkError } from "@lifeos/domain/tasks";

export async function GET(req: Request) {
  const userId = await getCurrentUserId();
  const url = new URL(req.url);
  const status = url.searchParams.get("status");

  const projectId = url.searchParams.get("projectId");
  const milestoneId = url.searchParams.get("milestoneId");
  const tasks = await listTasks(prisma, userId, {
    status: status ?? undefined,
    projectId: projectId ?? undefined,
    milestoneId: milestoneId ?? undefined,
  });
  return NextResponse.json(tasks);
}

export async function POST(req: Request) {
  const userId = await getCurrentUserId();
  const parsed = TaskCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "请核对任务标题、日期和时间段。" }, { status: 400 });
  const data = parsed.data;

  try {
    const task = await createTask(prisma, userId, data);
    after(async () => { await analyzeEnergy(userId, task.id); });
    return NextResponse.json(task, { status: 201 });
  } catch (error) {
    if (error instanceof TaskLinkError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    throw error;
  }
}
