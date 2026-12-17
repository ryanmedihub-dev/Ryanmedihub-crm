import { surgeryOverview } from "@/lib/owner/metrics/surgeryDept";
import { ownerRoute } from "@/lib/owner/route";

export const maxDuration = 60;
export const GET = ownerRoute(({ filters: { from, to, branch }, ctx }) => surgeryOverview({ from, to, branch }, ctx));
