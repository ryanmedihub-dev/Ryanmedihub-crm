import { metricRoute } from "@/lib/owner/metricRoute";

export const GET = metricRoute("hr.candidates", { cacheTtl: 120 });
