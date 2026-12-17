import { diagnoseEnergy } from "@/lib/energy-server";
import { getCurrentUserId } from "@/lib/user";

export async function POST() {
  const userId = await getCurrentUserId();
  const picks = await diagnoseEnergy(userId).catch(() => []);
  return Response.json({ picks });
}
