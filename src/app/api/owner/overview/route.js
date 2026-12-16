// The overview page in one call; each block has its own data or error.
import { todayISTKey } from "@/lib/dates";
import { overview } from "@/lib/owner/overview";
import { ownerRoute } from "@/lib/owner/route";

export const maxDuration = 60;
export const GET = ownerRoute(({ filters, ctx }) => overview(filters, ctx, { today: todayISTKey() }), { defaultPreset: "today", cacheTtl: 60 });
