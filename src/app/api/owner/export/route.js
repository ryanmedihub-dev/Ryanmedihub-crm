import { buildExport } from "@/lib/owner/export";
import { ownerRoute } from "@/lib/owner/route";
import OwnerExportLog from "@/models/OwnerExportLog";

export const maxDuration = 60;

// GET /api/owner/export?dataset=<id>&<filters>&format=xlsx|csv[&columns=a,b] → the file.
export const GET = ownerRoute(async ({ filters, query, ctx }) => {
  const { dataset, format, columns, ...own } = query;
  const started = Date.now();
  const all = { ...filters, ...own };
  const keys = columns ? String(columns).split(",").map((k) => k.trim()).filter(Boolean) : [];
  const file = await buildExport(dataset, all, ctx, { format, columns: keys });
  await OwnerExportLog.create({
    dataset, filters: { ...all, ...(keys.length && { columns: keys.join(",") }) }, entity: ctx.entity, format: file.format, rows: file.rowCount,
    truncated: file.truncated, ms: Date.now() - started, by: ctx.actor,
  }).catch((e) => console.error("[owner] export log", e));

  // Streamed: a plain response body over 4.5 MB is refused by Vercel.
  const CHUNK = 256 * 1024;
  let at = 0;
  const body = new ReadableStream({
    pull(controller) {
      if (at >= file.buffer.length) return controller.close();
      controller.enqueue(new Uint8Array(file.buffer.subarray(at, (at += CHUNK))));
    },
  });
  return new Response(body, {
    headers: {
      "Content-Type": file.contentType,
      "Content-Disposition": `attachment; filename="${file.fileName}"`,
      "Cache-Control": "no-store",
      "X-Row-Count": String(file.rowCount),
      "X-Truncated": file.truncated ? "1" : "0",
    },
  });
}, { cacheTtl: 0 });
