// Ad campaigns: list and create (owner panel writes, part 07).
import { createCampaign, listCampaigns } from "@/lib/owner/marketingWrites";
import { ownerRoute } from "@/lib/owner/route";

export const GET = ownerRoute(() => listCampaigns(), { cacheTtl: 0 });
export const POST = ownerRoute(async ({ req, ctx }) => createCampaign(await req.json(), ctx.actor), { write: true });
