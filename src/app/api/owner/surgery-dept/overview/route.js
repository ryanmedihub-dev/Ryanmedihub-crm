import { surgeryOverview } from "@/lib/owner/metrics/surgeryDept";
import { ownerRoute } from "@/lib/owner/route";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

export const maxDuration = 60;
export const GET = ownerRoute(({ filters: { from, to, branch }, ctx }) => surgeryOverview({ from, to, branch }, ctx));
