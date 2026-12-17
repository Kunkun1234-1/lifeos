import { CalibrationSchema } from "@lifeos/contracts/energy";
import { calibrateEnergy } from "@lifeos/domain/energy-log";
import { energyToday } from "@/lib/energy-server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/user";

export async function POST(req: Request) {
  const userId = await getCurrentUserId();
  const input = CalibrationSchema.safeParse(await req.json().catch(() => null));
  if (!input.success) return Response.json({ error: "校准档位无效" }, { status: 400 });
  await calibrateEnergy(prisma, userId, input.data);
  return Response.json(await energyToday(userId));
}
