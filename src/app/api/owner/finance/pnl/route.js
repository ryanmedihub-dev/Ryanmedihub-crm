import { metricRoute } from "@/lib/owner/metricRoute";

export const GET = metricRoute("finance.pnl", { cacheTtl: 120 });
