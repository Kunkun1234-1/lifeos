import { getCurrentUserId } from "@/lib/user";
import { prisma } from "@/lib/prisma";
import { issueDevice } from "@/lib/energy-device";
import { rateLimit } from "@/lib/rate-limit";

export async function GET() {
  const userId = await getCurrentUserId();
  const devices = await prisma.desktopCompanionToken.findMany({
    where: { userId, exchangeExpiresAt: null, revokedAt: null },
    select: { id: true, deviceName: true, lastSeenAt: true },
  });
  return Response.json(devices);
}
export async function POST() {
  const userId = await getCurrentUserId();
  if (!rateLimit(userId + ":pair", 5, 60000).ok) return Response.json({ error: "请稍后重试" }, { status: 429 });
  return Response.json({ code: await issueDevice(userId) }, { headers: { "Cache-Control": "no-store" } });
}
export async function DELETE(req: Request) {
  const userId = await getCurrentUserId();
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return Response.json({}, { status: 400 });
  await prisma.desktopCompanionToken.updateMany({ where: { userId, id, revokedAt: null }, data: { revokedAt: new Date() } });
  return Response.json({ ok: true });
}
