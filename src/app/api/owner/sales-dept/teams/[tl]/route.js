import { runMetric } from "@/lib/owner/registry";
import { ownerRoute } from "@/lib/owner/route";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

export const maxDuration = 60;
export const GET = ownerRoute(({ filters: { from, to, branch }, params, ctx }) => runMetric("salesOrg.team", { from, to, branch, tl: decodeURIComponent(params.tl) }, ctx));
