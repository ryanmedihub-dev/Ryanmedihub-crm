import { logList } from "@/lib/owner/ai/logs";
import { ownerRoute } from "@/lib/owner/route";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

// GET ?from&to&channel&feedback&q&failed&page&pageSize → activity rows + tokens per day.
// Not gated: the log stays readable when the assistant is turned off.
export const GET = ownerRoute(async ({ filters, query }) => {
  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 25));
  return logList({ ...filters, ...query }, { page, pageSize });
}, { cacheTtl: 0, defaultPreset: "thisMonth" });
