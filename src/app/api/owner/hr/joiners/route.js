import { metricRoute } from "@/lib/owner/metricRoute";

export const GET = metricRoute("hr.joiners", { cacheTtl: 120 });
