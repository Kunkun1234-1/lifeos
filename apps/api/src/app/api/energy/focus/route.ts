import { z } from "zod";
import { FeedbackSchema } from "@lifeos/contracts/energy";
import { settleFocus, applyFeedback } from "@lifeos/domain/energy-log";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/user";

const Focus = z.object({ deadline: z.number().int().positive(), minutes: z.number().int().min(1).max(180) });
export async function POST(req: Request) {
  const userId = await getCurrentUserId();
  const body = await req.json().catch(() => null);
  const reply = FeedbackSchema.extend({ taskId: z.string() }).safeParse(body);
  if (reply.success) {
    const { logId, feedback, taskId } = reply.data;
    const result = await applyFeedback(prisma, userId, taskId, logId, feedback, "focus_complete");
    return Response.json(result, { status: result ? 200 : 409 });
  }
  const input = Focus.safeParse(body);
  if (!input.success) return Response.json({ error: "计时参数无效" }, { status: 400 });
  return Response.json(await settleFocus(prisma, userId, input.data.deadline, input.data.minutes));
}
