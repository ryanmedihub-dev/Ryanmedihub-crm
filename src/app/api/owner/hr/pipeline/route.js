import { metricRoute } from "@/lib/owner/metricRoute";

export const maxDuration = 60;
export const GET = metricRoute("hr.pipeline", { cacheTtl: 30 });
