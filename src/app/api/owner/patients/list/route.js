import { metricRoute } from "@/lib/owner/metricRoute";

export const GET = metricRoute("patients.list", { cacheTtl: 30 });
