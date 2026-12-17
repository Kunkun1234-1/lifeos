import { analyzeEnergy } from "@/lib/energy-server";
import { getCurrentUserId } from "@/lib/user";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return Response.json({ updated: await analyzeEnergy(await getCurrentUserId(), (await params).id) });
}
