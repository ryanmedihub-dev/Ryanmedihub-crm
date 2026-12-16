import { ownerRoute } from "@/lib/owner/route";
import { runMetric } from "@/lib/owner/registry";

export const GET = ownerRoute(({ filters: { from, to, branch }, ctx }) => runMetric("sales.kpis", { from, to, branch }, ctx));
