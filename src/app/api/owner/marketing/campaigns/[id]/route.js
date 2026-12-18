// One ad campaign: edit, or delete when it has no spend and no leads.
import { deleteCampaign, updateCampaign } from "@/lib/owner/marketingWrites";
import { ownerRoute } from "@/lib/owner/route";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

export const PATCH = ownerRoute(async ({ req, ctx, params }) => updateCampaign(params.id, await req.json(), ctx.actor), { write: true });
export const DELETE = ownerRoute(({ params }) => deleteCampaign(params.id), { write: true });
