import { buildExport, fileResponse } from "@/lib/owner/export";
import { ownerRoute } from "@/lib/owner/route";
import OwnerExportLog from "@/models/OwnerExportLog";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

export const maxDuration = 60;

// GET /api/owner/export?dataset=<id>&<filters>&format=xlsx|csv[&columns=a,b][&hide=c,d] → the file.
export const GET = ownerRoute(async ({ filters, query, ctx }) => {
  const { dataset, format, columns, hide, ...own } = query;
  const started = Date.now();
  const all = { ...filters, ...own };
  const keys = columns ? String(columns).split(",").map((k) => k.trim()).filter(Boolean) : [];
  const hidden = hide ? String(hide).split(",").filter(Boolean) : [];
  const file = await buildExport(dataset, all, ctx, { format, columns: keys, hide: hidden });
  await OwnerExportLog.create({
    dataset, filters: { ...all, ...(keys.length && { columns: keys.join(",") }), ...(hidden.length && { hide: hidden.join(",") }) }, entity: ctx.entity, format: file.format, rows: file.rowCount,
    truncated: file.truncated, ms: Date.now() - started, by: ctx.actor,
  }).catch((e) => console.error("[owner] export log", e));

  return fileResponse(file);
}, { cacheTtl: 0 });
