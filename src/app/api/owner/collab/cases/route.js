import { metricRoute } from "@/lib/owner/metricRoute";

export const GET = metricRoute("collab.cases", { cacheTtl: 60 });
