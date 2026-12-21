import type { BusinessRequest, ToolDefinition } from "../mcp/tools";
import { LifeOsApiError } from "../mcp/api-client";

// Explicit imports keep the tool boundary independent of the public MCP URL,
// deployment protection and redirects. Handlers run inside the authenticated
// Next request, so getCurrentUserId(), business rules and after() still apply.
type Handler = (request: Request, context: { params: Promise<{ id: string; krId: string }> }) => Promise<Response>;
type Routes = Partial<Record<BusinessRequest["method"], Handler>>;
export const routes: Record<string, () => Promise<Routes>> = {
  "/api/achievements": () => import("../app/api/achievements/route"),
  "/api/achievements/:id/unlock": () => import("../app/api/achievements/[id]/unlock/route"),
  "/api/achievements/custom": () => import("../app/api/achievements/custom/route"),
  "/api/achievements/custom/:id": () => import("../app/api/achievements/custom/[id]/route"),
  "/api/analytics": () => import("../app/api/analytics/route"),
  "/api/areas": () => import("../app/api/areas/route"),
  "/api/assets": () => import("../app/api/assets/route"),
  "/api/assets/initialize": () => import("../app/api/assets/initialize/route"),
  "/api/assets/rollover": () => import("../app/api/assets/rollover/route"),
  "/api/assets/settings": () => import("../app/api/assets/settings/route"),
  "/api/assets/transactions": () => import("../app/api/assets/transactions/route"),
  "/api/assets/transactions/:id": () => import("../app/api/assets/transactions/[id]/route"),
  "/api/assets/transactions/:id/refund": () => import("../app/api/assets/transactions/[id]/refund/route"),
  "/api/battlepass": () => import("../app/api/battlepass/route"),
  "/api/battlepass/claim": () => import("../app/api/battlepass/claim/route"),
  "/api/commissions/complete": () => import("../app/api/commissions/complete/route"),
  "/api/commissions/today": () => import("../app/api/commissions/today/route"),
  "/api/dashboard": () => import("../app/api/dashboard/route"),
  "/api/decisions": () => import("../app/api/decisions/route"),
  "/api/decisions/:id": () => import("../app/api/decisions/[id]/route"),
  "/api/decisions/:id/review": () => import("../app/api/decisions/[id]/review/route"),
  "/api/energy/calibrate": () => import("../app/api/energy/calibrate/route"),
  "/api/energy/report": () => import("../app/api/energy/report/route"),
  "/api/energy/today": () => import("../app/api/energy/today/route"),
  "/api/equipment": () => import("../app/api/equipment/route"),
  "/api/equipment/equip": () => import("../app/api/equipment/equip/route"),
  "/api/events": () => import("../app/api/events/route"),
  "/api/events/:id/claim": () => import("../app/api/events/[id]/claim/route"),
  "/api/events/custom": () => import("../app/api/events/custom/route"),
  "/api/events/custom/:id": () => import("../app/api/events/custom/[id]/route"),
  "/api/freeze": () => import("../app/api/freeze/route"),
  "/api/gacha": () => import("../app/api/gacha/route"),
  "/api/gacha/pull": () => import("../app/api/gacha/pull/route"),
  "/api/goals": () => import("../app/api/goals/route"),
  "/api/goals/:id": () => import("../app/api/goals/[id]/route"),
  "/api/goals/:id/kr/:krId": () => import("../app/api/goals/[id]/kr/[krId]/route"),
  "/api/goals/:id/tree": () => import("../app/api/goals/[id]/tree/route"),
  "/api/habits": () => import("../app/api/habits/route"),
  "/api/habits/:id": () => import("../app/api/habits/[id]/route"),
  "/api/habits/:id/tick": () => import("../app/api/habits/[id]/tick/route"),
  "/api/home": () => import("../app/api/home/route"),
  "/api/home/shop/buy": () => import("../app/api/home/shop/buy/route"),
  "/api/inventory": () => import("../app/api/inventory/route"),
  "/api/inventory/rewards/:id": () => import("../app/api/inventory/rewards/[id]/route"),
  "/api/milestones": () => import("../app/api/milestones/route"),
  "/api/milestones/:id": () => import("../app/api/milestones/[id]/route"),
  "/api/notes": () => import("../app/api/notes/route"),
  "/api/notes/:id": () => import("../app/api/notes/[id]/route"),
  "/api/notes/:id/links": () => import("../app/api/notes/[id]/links/route"),
  "/api/notes/:id/move": () => import("../app/api/notes/[id]/move/route"),
  "/api/notes/:id/restore": () => import("../app/api/notes/[id]/restore/route"),
  "/api/notes/trash": () => import("../app/api/notes/trash/route"),
  "/api/notes/tree": () => import("../app/api/notes/tree/route"),
  "/api/periodic-tasks": () => import("../app/api/periodic-tasks/route"),
  "/api/periodic-tasks/:id": () => import("../app/api/periodic-tasks/[id]/route"),
  "/api/periodic-tasks/:id/check-in": () => import("../app/api/periodic-tasks/[id]/check-in/route"),
  "/api/periodic-tasks/week": () => import("../app/api/periodic-tasks/week/route"),
  "/api/principles": () => import("../app/api/principles/route"),
  "/api/principles/:id": () => import("../app/api/principles/[id]/route"),
  "/api/projects": () => import("../app/api/projects/route"),
  "/api/projects/:id": () => import("../app/api/projects/[id]/route"),
  "/api/projects/:id/tree": () => import("../app/api/projects/[id]/tree/route"),
  "/api/resin": () => import("../app/api/resin/route"),
  "/api/review": () => import("../app/api/review/route"),
  "/api/review/week-summary": () => import("../app/api/review/week-summary/route"),
  "/api/rewards": () => import("../app/api/rewards/route"),
  "/api/rewards/:id": () => import("../app/api/rewards/[id]/route"),
  "/api/rewards/:id/redeem": () => import("../app/api/rewards/[id]/redeem/route"),
  "/api/routines": () => import("../app/api/routines/route"),
  "/api/routines/:id": () => import("../app/api/routines/[id]/route"),
  "/api/routines/:id/complete": () => import("../app/api/routines/[id]/complete/route"),
  "/api/tasks": () => import("../app/api/tasks/route"),
  "/api/tasks/:id": () => import("../app/api/tasks/[id]/route"),
  "/api/tasks/:id/complete": () => import("../app/api/tasks/[id]/complete/route"),
  "/api/tasks/board-move": () => import("../app/api/tasks/board-move/route"),
  "/api/titles": () => import("../app/api/titles/route"),
  "/api/titles/equip": () => import("../app/api/titles/equip/route"),
  "/api/user": () => import("../app/api/user/route"),
};

export async function dispatch(tool: ToolDefinition, input: BusinessRequest, version?: string) {
  const load = routes[tool.route];
  if (!load || input.method !== tool.method) throw new Error("Unregistered operation");
  const handler = (await load())[tool.method];
  if (!handler) throw new Error("Unsupported operation");
  const url = new URL(input.path, "http://lifeos.internal");
  for (const [key, value] of Object.entries(input.query ?? {})) {
    if (value != null && value !== "") url.searchParams.set(key, String(value));
  }
  const params = { id: "", krId: "" };
  const segments = url.pathname.split("/");
  for (const [i, segment] of tool.route.split("/").entries()) {
    if (segment === ":id" || segment === ":krId") params[segment.slice(1) as keyof typeof params] = decodeURIComponent(segments[i]);
    else if (segments[i] !== segment) throw new Error("Unexpected route");
  }
  const headers = new Headers({ "Content-Type": "application/json" });
  if (version) headers.set("If-Match", JSON.stringify(version));
  if (input.idempotencyKey) headers.set("Idempotency-Key", input.idempotencyKey);
  const request = new Request(url, { method: input.method, headers, body: JSON.stringify(input.body) });
  const response = await handler(request, { params: Promise.resolve(params) });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new LifeOsApiError(response.status, payload);
  if (payload == null) throw new Error("Missing operation receipt");
  return payload;
}
