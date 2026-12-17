import { getCurrentUserId } from "@/lib/user";
import { catContext } from "../../../../cat/context";

export async function GET() {
  return Response.json(await catContext(await getCurrentUserId()), { headers: { "Cache-Control": "private, no-store" } });
}
