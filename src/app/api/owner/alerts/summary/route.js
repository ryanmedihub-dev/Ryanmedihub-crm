import { after } from "next/server";
import { STALE_MS, lastRun, runAlerts } from "@/lib/owner/alerts/run";
import { summary } from "@/lib/owner/alerts/store";
import { ownerRoute } from "@/lib/owner/route";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

export const maxDuration = 60; // the background run, when the last one is stale

// GET → open counts by department × severity, newest 8, last run. Starts a background run when stale.
export const GET = ownerRoute(async ({ ctx }) => {
  const run = await lastRun();
  if (!run?.lastRunAt || Date.now() - new Date(run.lastRunAt).getTime() > STALE_MS) {
    after(() => runAlerts().catch((e) => console.error("[owner-alerts] background run", e)));
  }
  return summary(ctx.entity);
}, { cacheTtl: 0 });
