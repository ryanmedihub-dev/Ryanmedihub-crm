import { fileResponse } from "@/lib/owner/export";
import { parseBooks, parseMonth, templateFile } from "@/lib/owner/metrics/targets";
import { ownerRoute } from "@/lib/owner/route";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

// GET ?year&month&books → the targets sheet, filled with the month's current targets.
export const GET = ownerRoute(async ({ query, ctx }) => fileResponse(await templateFile({ ...parseMonth(query), books: parseBooks(query.books, ctx.entity) })), { cacheTtl: 0 });
