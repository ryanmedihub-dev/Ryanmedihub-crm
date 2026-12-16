import { metricRoute } from "@/lib/owner/metricRoute";

export const GET = metricRoute("finance.expenseList", { cacheTtl: 30 });
