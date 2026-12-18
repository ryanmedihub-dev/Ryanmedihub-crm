// GET /api/owner/export/count?dataset=<id>&<filters> → { count, capped }: rows the download would have.
import { countRows } from "@/lib/owner/export";
import { ownerRoute } from "@/lib/owner/route";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

export const maxDuration = 60;
export const GET = ownerRoute(({ filters, query, ctx }) => {
  const { dataset, format: _format, columns: _columns, ...own } = query;
  return countRows(dataset, { ...filters, ...own }, ctx);
}, { cacheTtl: 60 });
