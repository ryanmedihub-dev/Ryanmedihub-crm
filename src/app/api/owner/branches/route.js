import { metricRoute } from "@/lib/owner/metricRoute";

export const maxDuration = 60;
// GET ?from&to&group=all|main|collab → every branch, one row each.
export const GET = metricRoute("branches.list");
