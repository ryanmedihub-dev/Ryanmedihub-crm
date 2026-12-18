import { metricRoute } from "@/lib/owner/metricRoute";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

export const maxDuration = 60;
// GET ?from&to → one branch in full (the path's branch, not the filter's).
export const GET = metricRoute("branches.detail");
