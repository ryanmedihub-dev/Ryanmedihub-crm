import { metricRoute } from "@/lib/owner/metricRoute";

export const GET = metricRoute("inventory.list", { cacheTtl: 120 });
