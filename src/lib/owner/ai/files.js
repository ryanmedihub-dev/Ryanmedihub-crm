// The Excel file behind an OwnerAiFile, built now from its stored parameters, in the books it was
// made in. Used by the panel download and by WhatsApp.
import mongoose from "mongoose";
import OwnerAiFile from "@/models/OwnerAiFile";
import { runQuery } from "@/lib/owner/ai/queryData";
import { EXPORT_QUERY_ROWS } from "@/lib/owner/ai/limits";
import { buildExport } from "@/lib/owner/export";
import { OwnerParamError } from "@/lib/owner/params";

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

// → { buffer, fileName, contentType, format, rowCount, truncated }
export async function buildAiFile(id, ctx) {
  if (!mongoose.isValidObjectId(id)) throw new OwnerParamError("File not found", 404);
  const f = await OwnerAiFile.findById(id).lean();
  if (!f) throw new OwnerParamError("File not found", 404);
  const fileCtx = { ...ctx, entity: f.entity || ctx.entity };
  if (f.kind !== "query") return buildExport(f.dataset, f.filters || {}, fileCtx, { columns: f.columns });
  const { rows } = await runQuery({ collection: f.sourceCollection, pipeline_json: f.pipelineJson }, fileCtx, { limit: EXPORT_QUERY_ROWS });
  const file = await buildExport(queryDataset(f, rows), {}, fileCtx);
  return { ...file, fileName: `${(f.title || "Assistant query").replace(/[^\w .()-]+/g, " ")}.${file.format}` };
}
