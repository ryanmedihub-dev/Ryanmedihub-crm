import { metricRoute } from "@/lib/owner/metricRoute";

export const GET = metricRoute("team.headcount", { cacheTtl: 120 });
