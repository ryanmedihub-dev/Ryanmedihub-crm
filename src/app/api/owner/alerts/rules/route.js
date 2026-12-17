import { ruleList } from "@/lib/owner/alerts/store";
import { ownerRoute } from "@/lib/owner/route";

// GET → every alert rule: defaults, the owner's overrides, last run (Settings → Alert rules).
export const GET = ownerRoute(async () => ruleList(), { cacheTtl: 0 });
