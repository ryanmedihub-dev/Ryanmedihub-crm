import mongoose from "mongoose";
import { runQuery } from "@/lib/owner/ai/queryData";
import { EXPORT_QUERY_ROWS } from "@/lib/owner/ai/limits";
import { buildExport, fileResponse } from "@/lib/owner/export";
import { OwnerParamError } from "@/lib/owner/params";
import { ownerRoute } from "@/lib/owner/route";
import OwnerAiFile from "@/models/OwnerAiFile";

export const maxDuration = 60;

// Columns of a query file: the rows' own keys; nested values as text.
const flat = (v) => (v && typeof v === "object" && !(v instanceof Date) ? JSON.stringify(v) : v);
function queryDataset(file, rows) {
  const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  return {
    id: "ai.query", title: file.title || "Assistant query", description: "Made by the AI assistant from a read-only query.", filters: [],
    columns: keys.map((key) => ({ key, label: key, type: rows.some((r) => r[key] instanceof Date) ? "datetime" : rows.every((r) => r[key] == null || typeof r[key] === "number") ? "number" : undefined })),
    maxRows: EXPORT_QUERY_ROWS,
    query: async () => rows.map((r) => Object.fromEntries(keys.map((k) => [k, flat(r[k])]))),
  };
}

// GET → the Excel file, built now from the stored parameters, in the books it was made in.
// Not gated on OWNER_AI_ENABLED: a file already sent stays downloadable.
export const GET = ownerRoute(async ({ params, ctx }) => {
  if (!mongoose.isValidObjectId(params.id)) throw new OwnerParamError("File not found", 404);
  const f = await OwnerAiFile.findById(params.id).lean();
  if (!f) throw new OwnerParamError("File not found", 404);
  const fileCtx = { ...ctx, entity: f.entity || ctx.entity };
  const file = f.kind === "query"
    ? await buildExport(queryDataset(f, (await runQuery({ collection: f.sourceCollection, pipeline_json: f.pipelineJson }, fileCtx, { limit: EXPORT_QUERY_ROWS })).rows), {}, fileCtx)
    : await buildExport(f.dataset, f.filters || {}, fileCtx, { columns: f.columns });
  return fileResponse(file, f.kind === "query" ? `${(f.title || "Assistant query").replace(/[^\w .()-]+/g, " ")}.${file.format}` : file.fileName);
}, { cacheTtl: 0 });
