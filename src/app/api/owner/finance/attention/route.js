import { metricRoute } from "@/lib/owner/metricRoute";

export const GET = metricRoute("finance.attention", { cacheTtl: 120 });
