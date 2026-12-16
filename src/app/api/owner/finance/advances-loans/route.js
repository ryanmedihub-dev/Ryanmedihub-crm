import { metricRoute } from "@/lib/owner/metricRoute";

export const GET = metricRoute("finance.advancesLoans", { cacheTtl: 120 });
