import { exchangeDevice } from "@/lib/energy-device";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const token = typeof body?.code === "string" && /^[\w-]{43}$/.test(body.code) && await exchangeDevice(body.code);
  return token ? Response.json({ token }, { headers: { "Cache-Control": "no-store" } }) : Response.json({}, { status: 401 });
}
