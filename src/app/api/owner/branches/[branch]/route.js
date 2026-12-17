import { metricRoute } from "@/lib/owner/metricRoute";

export const maxDuration = 60;
// GET ?from&to → one branch in full (the path's branch, not the filter's).
export const GET = metricRoute("branches.detail");
