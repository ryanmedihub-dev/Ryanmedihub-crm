// Saves the new rows of an upload (in chunks of up to 2,000 rows).
import { commitLeads } from "@/lib/owner/marketingWrites";
import { ownerRoute } from "@/lib/owner/route";

export const maxDuration = 60;
export const POST = ownerRoute(async ({ req, ctx }) => commitLeads(await req.json(), ctx.actor), { write: true });
