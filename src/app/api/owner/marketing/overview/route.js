import { marketingOverview } from "@/lib/owner/metrics/marketingDept";
import { ownerRoute } from "@/lib/owner/route";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

export const maxDuration = 60;
export const GET = ownerRoute(({ filters, ctx }) => marketingOverview({ from: filters.from, to: filters.to, branch: filters.branch }, ctx));
