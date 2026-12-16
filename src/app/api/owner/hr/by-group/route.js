import { metricRoute } from "@/lib/owner/metricRoute";

export const GET = metricRoute("hr.byGroup", { cacheTtl: 120 });
