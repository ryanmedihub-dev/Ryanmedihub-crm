// Saves the new rows of an upload (in chunks of up to 2,000 rows).
import { commitLeads } from "@/lib/owner/marketingWrites";
import { ownerRoute } from "@/lib/owner/route";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

export const maxDuration = 60;
export const POST = ownerRoute(async ({ req, ctx }) => commitLeads(await req.json(), ctx.actor), { write: true });
