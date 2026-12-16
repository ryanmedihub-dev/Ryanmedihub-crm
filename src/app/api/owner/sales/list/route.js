import { metricRoute } from "@/lib/owner/metricRoute";

export const GET = metricRoute("sales.list", { cacheTtl: 30 });
