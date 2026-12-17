import { salesOverview } from "@/lib/owner/metrics/salesOrg";
import { ownerRoute } from "@/lib/owner/route";

export const maxDuration = 60;
export const GET = ownerRoute(({ filters: { from, to, branch, compare }, ctx }) => salesOverview({ from, to, branch, compare }, ctx));
