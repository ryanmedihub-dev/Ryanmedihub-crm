import { parseBooks, parseMonth, saveTargets, scopeItems, targetRows } from "@/lib/owner/metrics/targets";
import { ownerRoute } from "@/lib/owner/route";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

// GET ?year&month&books → who can have a target and the targets set. PUT { year, month, books, rows } → upserts.
export const GET = ownerRoute(async ({ query, ctx }) => {
  const m = parseMonth(query), books = parseBooks(query.books, ctx.entity);
  const [items, targets] = await Promise.all([scopeItems(), targetRows({ ...m, books })]);
  return { ...m, books, items, targets };
}, { cacheTtl: 0 });

export const PUT = ownerRoute(async ({ req, ctx }) => {
  const body = await req.json().catch(() => ({}));
  return saveTargets({ ...parseMonth(body), books: parseBooks(body.books, ctx.entity), rows: body.rows }, ctx.actor);
}, { cacheTtl: 0, write: true });
