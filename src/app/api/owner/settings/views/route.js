import { ownerRoute } from "@/lib/owner/route";
import { listViews, saveViews } from "@/lib/owner/views";

// A person's saved table views. GET ?table=<id>; PUT { table, views: [{ name, query, hidden, sort }] } replaces that table's list.
export const GET = ownerRoute(({ query, ctx }) => listViews(query.table, ctx.actor), { cacheTtl: 0 });
export const PUT = ownerRoute(async ({ req, ctx }) => saveViews(await req.json().catch(() => null), ctx.actor), { cacheTtl: 0 });
