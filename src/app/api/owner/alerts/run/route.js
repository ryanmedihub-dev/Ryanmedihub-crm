import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import dbConnect from "@/lib/db";
import { warmup } from "@/lib/masterData";
import { runAlerts } from "@/lib/owner/alerts/run";
import { ownerRoute } from "@/lib/owner/route";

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
  return NextResponse.json({ success: true, data: await runAlerts() });
}

// POST: "Refresh alerts" from the panel (owner / super-admin session).
export const POST = ownerRoute(async () => runAlerts(), { cacheTtl: 0 });
