// Daily ad spend: one row per (IST day, campaign), saved as an upsert.
import { saveSpendDay, spendDay } from "@/lib/owner/marketingWrites";
import { ownerRoute } from "@/lib/owner/route";

export const GET = ownerRoute(({ query }) => spendDay(query.date), { cacheTtl: 0 });
export const PUT = ownerRoute(async ({ req, ctx }) => { const b = await req.json(); return saveSpendDay(b.date, b.entries, ctx.actor); }, { write: true });
