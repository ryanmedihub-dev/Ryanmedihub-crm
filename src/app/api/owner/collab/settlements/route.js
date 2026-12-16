import { metricRoute } from "@/lib/owner/metricRoute";

export const GET = metricRoute("collab.settlements", { cacheTtl: 60 });
