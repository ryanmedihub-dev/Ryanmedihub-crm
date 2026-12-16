// Checks parsed sheet rows for one campaign; writes nothing.
import { validateLeads } from "@/lib/owner/marketingWrites";
import { ownerRoute } from "@/lib/owner/route";

export const maxDuration = 60;
export const POST = ownerRoute(async ({ req }) => validateLeads(await req.json()), { cacheTtl: 0 });
