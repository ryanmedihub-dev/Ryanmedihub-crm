// The last downloads from the owner panel (and its assistant), newest first.
import { getDataset } from "@/lib/owner/registry";
import { ownerRoute } from "@/lib/owner/route";
import OwnerExportLog from "@/models/OwnerExportLog";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

export const GET = ownerRoute(async () => (await OwnerExportLog.find().sort({ at: -1 }).limit(30).lean()).map((l) => ({
  id: String(l._id), dataset: l.dataset, title: getDataset(l.dataset)?.title || l.dataset, filters: l.filters || {}, entity: l.entity, format: l.format,
  rows: l.rows, truncated: !!l.truncated, by: l.by?.name || l.by?.email || "", at: l.at,
})), { cacheTtl: 0 });
