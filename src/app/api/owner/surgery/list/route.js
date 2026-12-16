import { metricRoute } from "@/lib/owner/metricRoute";

export const GET = metricRoute("surgery.list", { cacheTtl: 30 });
