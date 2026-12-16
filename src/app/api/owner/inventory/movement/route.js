import { metricRoute } from "@/lib/owner/metricRoute";

export const GET = metricRoute("inventory.movement", { cacheTtl: 30 });
