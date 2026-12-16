import { metricRoute } from "@/lib/owner/metricRoute";

export const GET = metricRoute("inventory.kpis", { cacheTtl: 120 });
