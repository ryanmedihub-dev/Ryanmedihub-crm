import { ruleList } from "@/lib/owner/alerts/store";
import { ownerRoute } from "@/lib/owner/route";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

// GET → every alert rule: defaults, the owner's overrides, last run (Settings → Alert rules).
export const GET = ownerRoute(async () => ruleList(), { cacheTtl: 0 });
