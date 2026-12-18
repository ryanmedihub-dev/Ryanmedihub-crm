// Every download: what it is, its filters and columns (no data).
import { listDatasets } from "@/lib/owner/registry";
import { ownerRoute } from "@/lib/owner/route";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

export const GET = ownerRoute(() => listDatasets().map((d) => ({
  id: d.id, department: d.department, title: d.title, description: d.description, raw: !!d.raw,
  filters: d.filters || [], columns: d.columns.map((c) => ({ key: c.key, label: c.label })), fastCount: !!d.count,
})), { cacheTtl: 3600 });
