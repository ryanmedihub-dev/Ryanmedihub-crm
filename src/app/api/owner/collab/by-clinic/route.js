import { metricRoute } from "@/lib/owner/metricRoute";

export const GET = metricRoute("collab.byClinic", { cacheTtl: 60 });
