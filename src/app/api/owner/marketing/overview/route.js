import { marketingOverview } from "@/lib/owner/metrics/marketingDept";
import { ownerRoute } from "@/lib/owner/route";

export const maxDuration = 60;
export const GET = ownerRoute(({ filters, ctx }) => marketingOverview({ from: filters.from, to: filters.to, branch: filters.branch }, ctx));
