import { metricRoute } from "@/lib/owner/metricRoute";

export const GET = metricRoute("finance.receivables", { cacheTtl: 120 });
