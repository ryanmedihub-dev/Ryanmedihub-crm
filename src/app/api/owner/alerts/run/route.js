import { NextResponse, after } from "next/server";
import { timingSafeEqual } from "node:crypto";
import dbConnect from "@/lib/db";
import { warmup } from "@/lib/masterData";
import { runAlerts } from "@/lib/owner/alerts/run";
import { cacheInvalidate } from "@/lib/cache";
import { ownerRoute } from "@/lib/owner/route";
import { GET as financeOverview } from "@/app/api/owner/finance/overview/route";
import { GET as home } from "@/app/api/owner/overview/route";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

export const maxDuration = 60;

// Vercel Cron sends GET with "Authorization: Bearer <CRON_SECRET>". No secret set → always refused.
function cronAllowed(req) {
  const secret = process.env.CRON_SECRET;
  const got = req.headers.get("authorization") || "";
  const want = `Bearer ${secret}`;
  return !!secret && got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

export async function GET(req) {
  if (!cronAllowed(req)) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  await dbConnect();
  await warmup();
  const data = await runAlerts();
  await cacheInvalidate("owner-panel"); // Home lists the open alerts
  // Then the panel's first views for each books, so the first visit is quick (Fixes 02, 5.6).
  after(async () => {
    for (const entity of ["ALL", "RYAN", "LADOLCE"]) {
      for (const [route, path] of [[home, "/api/owner/overview"], [financeOverview, "/api/owner/finance/overview"]]) {
        for (const part of ["critical", "secondary"]) { // the pages load in two calls
          await route.warm(path, entity, { part }).catch((err) => console.error("[owner] cache warm", path, entity, part, err?.message || err));
        }
      }
    }
  });
  return NextResponse.json({ success: true, data });
}

// POST: "Refresh alerts" from the panel (owner / super-admin session).
export const POST = ownerRoute(async () => runAlerts(), { cacheTtl: 0, write: true });
