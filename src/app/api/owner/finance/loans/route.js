import { metricRoute } from "@/lib/owner/metricRoute";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

export const maxDuration = 60;
export const GET = metricRoute("finance.loansFinanceCompanies", { cacheTtl: 120 });
