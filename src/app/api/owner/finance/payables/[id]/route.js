import { metricRoute } from "@/lib/owner/metricRoute";

export const maxDuration = 60;
export const GET = metricRoute("finance.payableDetail", { cacheTtl: 30 });
