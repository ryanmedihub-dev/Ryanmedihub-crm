import { runMetric } from "@/lib/owner/registry";
import { ownerRoute } from "@/lib/owner/route";

export const maxDuration = 60;
export const GET = ownerRoute(({ filters: { from, to, branch }, params, ctx }) => runMetric("salesOrg.team", { from, to, branch, tl: decodeURIComponent(params.tl) }, ctx));
