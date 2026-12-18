import { startFresh } from "@/lib/owner/alerts/store";
import { ownerRoute } from "@/lib/owner/route";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

export const maxDuration = 60;

// POST: "Start fresh" — every alert item there now is marked as seen; only new problems alert from now on.
export const POST = ownerRoute(async ({ ctx }) => startFresh(ctx.actor), { cacheTtl: 0, write: true });
