import { metricRoute } from "@/lib/owner/metricRoute";

export const GET = metricRoute("hr.kpis", { cacheTtl: 120 });
