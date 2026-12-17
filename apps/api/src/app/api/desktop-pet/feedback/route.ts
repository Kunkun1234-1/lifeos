import { z } from "zod";
import { deviceUser } from "@/lib/energy-device";
import { applyFeedback, settleFocus } from "@lifeos/domain/energy-log";
import { FeedbackSchema } from "@lifeos/contracts/energy";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";

export async function POST(req: Request) {
  const id = await deviceUser(req);
  if (!id) return Response.json({}, { status: 401 });
  if (!rateLimit(id + ":focus", 6, 60000).ok) return Response.json({}, { status: 429 });
  const input = z.object({ deadline: z.number().int(), minutes: z.number().int().min(1).max(180), feedback: FeedbackSchema.shape.feedback.optional() })
    .safeParse(await req.json().catch(() => null));
  if (!input.success || Math.abs(Date.now() - input.data.deadline) > 300000) return Response.json({}, { status: 400 });
  const { deadline, minutes, feedback } = input.data;
  const receipt = await settleFocus(prisma, id, deadline, minutes);
  if (feedback) await applyFeedback(prisma, id, receipt.taskId, receipt.logId, feedback, "focus_complete");
  return Response.json({ ok: true });
}
