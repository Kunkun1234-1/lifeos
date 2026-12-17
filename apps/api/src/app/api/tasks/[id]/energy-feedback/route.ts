import { after } from "next/server";
import { analyzeFatigue } from "@/lib/energy-server";
import { FeedbackSchema } from "@lifeos/contracts/energy";
import { applyFeedback } from "@lifeos/domain/energy-log";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/user";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getCurrentUserId();
  const parsed = FeedbackSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "体感参数无效" }, { status: 400 });
  const { logId, feedback } = parsed.data;
  const result = await applyFeedback(prisma, userId, (await params).id, logId, feedback);
  if (result?.abnormal) after(() => analyzeFatigue(userId, logId));
  return result ? Response.json(result) : Response.json({ error: "该任务尚未结算或已反馈" }, { status: 409 });
}
