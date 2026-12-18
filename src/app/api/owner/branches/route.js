import { metricRoute } from "@/lib/owner/metricRoute";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

export const maxDuration = 60;
// GET ?from&to&group=all|main|collab → every branch, one row each.
export const GET = metricRoute("branches.list");
