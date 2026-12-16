import { metricRoute } from "@/lib/owner/metricRoute";

export const GET = metricRoute("collab.kpis", { cacheTtl: 60 });
