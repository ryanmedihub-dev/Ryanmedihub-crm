import { act, getAlert } from "@/lib/owner/alerts/store";
import { ownerRoute } from "@/lib/owner/route";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

// GET → one alert with its items. PATCH { action: "resolve" | "snooze" | "reopen", days?, note? }.
export const GET = ownerRoute(async ({ params, ctx }) => getAlert(params.id, ctx.entity), { cacheTtl: 0 });
export const PATCH = ownerRoute(async ({ req, params, ctx }) => act(params.id, await req.json().catch(() => ({})), ctx.entity, ctx.actor), { cacheTtl: 0, write: true });
