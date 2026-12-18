import { after } from "next/server";
import { runAlerts } from "@/lib/owner/alerts/run";
import { setRuleOverride } from "@/lib/owner/alerts/store";
import { ownerRoute } from "@/lib/owner/route";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

export const maxDuration = 60; // the rule's re-run after the response

// PATCH { muted?, severity?, settings? } → the rule's overrides; then the rule runs again in the background.
export const PATCH = ownerRoute(async ({ req, params, ctx }) => {
  const saved = await setRuleOverride(params.ruleId, await req.json().catch(() => ({})), ctx.actor);
  after(() => runAlerts({ ruleIds: [params.ruleId] }).catch((e) => console.error("[owner-alerts] rule re-run", e)));
  return saved;
}, { cacheTtl: 0 });
