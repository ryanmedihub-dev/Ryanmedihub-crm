// The overview page in one call; each block has its own data or error.
import { todayISTKey } from "@/lib/dates";
import { overview } from "@/lib/owner/overview";
import { ownerRoute } from "@/lib/owner/route";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

export const maxDuration = 60;
export const GET = ownerRoute(({ filters, ctx, query }) => overview(filters, ctx, { today: todayISTKey(), part: query.part }), { defaultPreset: "today", cacheTtl: 60 });
