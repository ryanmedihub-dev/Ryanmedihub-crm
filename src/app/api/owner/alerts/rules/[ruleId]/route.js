import { setRuleOverride } from "@/lib/owner/alerts/store";
import { ownerRoute } from "@/lib/owner/route";

// PATCH { muted?, severity?, settings? } → the rule's overrides (Settings, part 04).
export const PATCH = ownerRoute(async ({ req, params, ctx }) => setRuleOverride(params.ruleId, await req.json().catch(() => ({})), ctx.actor), { cacheTtl: 0 });
