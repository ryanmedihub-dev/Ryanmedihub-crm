import { clinicOverview } from "@/lib/owner/metrics/clinic";
import { ownerRoute } from "@/lib/owner/route";

export const maxDuration = 60;
export const GET = ownerRoute(({ filters: { from, to, branch }, ctx }) => clinicOverview({ from, to, branch }, ctx));
