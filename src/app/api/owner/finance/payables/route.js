import { metricRoute } from "@/lib/owner/metricRoute";

export const GET = metricRoute("finance.payables", { cacheTtl: 120 });
