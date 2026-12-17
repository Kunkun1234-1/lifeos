import { routineMatchesDate, decodeNotes } from "@/lib/routine-schedule";
import { after } from "next/server";
import { analyzeEnergy } from "@/lib/energy-server";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/user";
import { TaskUpdateSchema } from "@/lib/validators";
import {
  deleteTask,
  TaskCompletionRequiredError,
  TaskLinkError,
  TaskNotFoundError,
  updateTask,
} from "@lifeos/domain/tasks";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Params) {
  const userId = await getCurrentUserId();
  const { id } = await params;
  const body = await req.json();
  const parsed = TaskUpdateSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "任务参数无效" }, { status: 400 });
  const data = parsed.data;

  try {
    if (data.schedule && "routineId" in data.schedule) {
      const routine = await prisma.routine.findFirst({ where: { id: data.schedule.routineId, userId, archived: false } });
      if (!routine || !decodeNotes(routine.notes).meta || !routineMatchesDate(routine, data.schedule.scheduledDate)) {
        throw new TaskLinkError("该日期没有此日程");
      }
    }
    const task = await updateTask(prisma, userId, id, data);
    if (task.energySource !== "user" && (data.title || data.notes !== undefined || data.areaId !== undefined)) {
      after(async () => { await analyzeEnergy(userId, id); });
    }
    return NextResponse.json(task);
  } catch (error) {
    if (error instanceof TaskNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    if (error instanceof TaskLinkError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (error instanceof TaskCompletionRequiredError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    throw error;
  }
}

export async function DELETE(_req: Request, { params }: Params) {
  const userId = await getCurrentUserId();
  const { id } = await params;
  try {
    await deleteTask(prisma, userId, id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof TaskNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    throw error;
  }
}
