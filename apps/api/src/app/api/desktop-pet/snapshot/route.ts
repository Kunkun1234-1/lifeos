import { deviceUser, deviceSnapshot } from "@/lib/energy-device";

export async function GET(req: Request) {
  const id = await deviceUser(req);
  if (!id) return Response.json({}, { status: 401 });
  return Response.json(await deviceSnapshot(id), { headers: { "Cache-Control": "no-store" } });
}
