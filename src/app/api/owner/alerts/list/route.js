import { list } from "@/lib/owner/alerts/store";
import { ownerRoute } from "@/lib/owner/route";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

// GET ?status=open|snoozed|resolved&department=&severity=&q=&itemId=&page=&pageSize= → { rows, total }
export const GET = ownerRoute(async ({ query, ctx }) => {
  const page = Math.max(1, Number(query.page) || 1), pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 25));
  return list({ status: query.status ?? "open", department: query.department, severity: query.severity, q: query.q, itemId: query.itemId }, ctx.entity, { page, pageSize });
}, { cacheTtl: 0 });
