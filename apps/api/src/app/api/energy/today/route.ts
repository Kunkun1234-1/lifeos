import { energyToday } from "@/lib/energy-server";
import { getCurrentUserId } from "@/lib/user";

export async function GET() {
  return Response.json(await energyToday(await getCurrentUserId()));
}
