// Dataset → Excel / CSV. Runs on the server for the owner panel's downloads and its assistant.
import * as XLSX from "xlsx";
import { ENTITIES } from "@/lib/entities";
import { branchLabel } from "@/lib/owner/filters";
import { formatDate, formatDateTime } from "@/lib/owner/format";
import { OwnerParamError, getDataset } from "@/lib/owner/registry";

const CSV_ABOVE = 50_000; // a bigger workbook takes too much memory for one function
const FORMATS = { money: "#,##,##0.00", date: "dd-mmm-yyyy", datetime: "dd-mmm-yyyy hh:mm", percent: '0.0"%"' };
const IST_MS = 5.5 * 60 * 60 * 1000;
// Excel dates have no timezone: write the IST wall clock as a serial number.
const serial = (d) => (new Date(d).getTime() + IST_MS) / 86_400_000 + 25_569;
const blank = (v) => v === null || v === undefined || v === "";
const isDate = (t) => t === "date" || t === "datetime";
const isNumber = (t) => t === "money" || t === "number" || t === "percent";
export const booksLabel = (entity) => ENTITIES[entity]?.label || "Combined";

function cell(value, type) {
  if (blank(value)) return null;
  if (isDate(type)) {
    const v = serial(value);
    return Number.isNaN(v) ? null : { t: "n", v: type === "date" ? Math.floor(v) : v, z: FORMATS[type] };
  }
  if (isNumber(type)) return Number.isFinite(Number(value)) ? { t: "n", v: Number(value), ...(FORMATS[type] && { z: FORMATS[type] }) } : null;
  return { t: "s", v: String(value).slice(0, 32_767) };
}

// SheetJS's free build can't freeze panes; add the element to the sheet's XML.
function freezeHeader(buffer) {
  const zip = XLSX.CFB.read(buffer, { type: "buffer" });
  const sheet = XLSX.CFB.find(zip, "/xl/worksheets/sheet1.xml");
  const xml = Buffer.from(sheet.content).toString("utf8");
  const pane = '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>';
  const out = xml.replace(/<sheetView ([^>]*?)\/>/, `<sheetView $1>${pane}</sheetView>`);
  if (out === xml) return buffer;
  sheet.content = Buffer.from(out, "utf8");
  sheet.size = sheet.content.length;
  return Buffer.from(XLSX.CFB.write(zip, { fileType: "zip", type: "buffer", compression: true }));
}

function toXlsx(dataset, rows, about) {
  const cols = dataset.columns;
  const ws = XLSX.utils.aoa_to_sheet([cols.map((c) => c.label), ...rows.map((r) => cols.map((c) => cell(r[c.key], c.type)))]);
  ws["!cols"] = cols.map((c) => {
    const sample = rows.slice(0, 200).map((r) => (blank(r[c.key]) ? 0 : isDate(c.type) ? 17 : String(r[c.key]).length + (isNumber(c.type) ? 4 : 0)));
    return { wch: Math.min(50, Math.max(c.label.length, ...sample, 6) + 2) };
  });
  ws["!autofilter"] = { ref: ws["!ref"] };
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, dataset.title.replace(/[[\]:*?/\\]/g, " ").slice(0, 31));
  const info = XLSX.utils.aoa_to_sheet(about);
  info["!cols"] = [{ wch: 18 }, { wch: 90 }];
  XLSX.utils.book_append_sheet(wb, info, "About");
  return freezeHeader(XLSX.write(wb, { type: "buffer", bookType: "xlsx", compression: true }));
}

function toCsv(dataset, rows) {
  const text = (v, type) => {
    if (blank(v)) return "";
    let s = type === "date" ? formatDate(v) : type === "datetime" ? formatDateTime(v) : String(v);
    // A typed-in text that starts like a formula would run when the file is opened in Excel.
    if (!type && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const cols = dataset.columns;
  const lines = [cols.map((c) => text(c.label)), ...rows.map((r) => cols.map((c) => text(r[c.key], c.type)))];
  return Buffer.from(`﻿${lines.map((l) => l.join(",")).join("\r\n")}\r\n`, "utf8");
}

// filters: parseOwnerFilters() output plus the dataset's own (status, agent, …).
// ctx: { entity, actor }. limit: lower cap, e.g. for a file sent on WhatsApp.
// columns: column keys to keep (in the dataset's order); empty = all.
export function pickColumns(dataset, keys) {
  const unknown = keys.filter((k) => !dataset.columns.some((c) => c.key === k));
  if (unknown.length) throw new OwnerParamError(`Unknown column: ${unknown.join(", ")}`);
  return dataset.columns.filter((c) => keys.includes(c.key));
}

// Rows the download would have, up to its cap: the dataset's own count when it has one.
export async function countRows(datasetId, filters, ctx) {
  const dataset = getDataset(datasetId);
  if (!dataset) throw new OwnerParamError(`Unknown download "${datasetId}"`);
  const max = dataset.maxRows || 100_000;
  if (dataset.count) { const n = await dataset.count(filters, ctx); return { count: Math.min(n, max), capped: n > max }; }
  let n = 0;
  for await (const row of await dataset.query(filters, ctx)) { if (row && ++n > max) return { count: max, capped: true }; }
  return { count: n, capped: false };
}

// hide: column keys to leave out (a grid's hidden columns); keys the dataset doesn't have are ignored.
export async function buildExport(datasetId, filters, ctx, { format = "xlsx", limit, columns, hide } = {}) {
  const found = typeof datasetId === "string" ? getDataset(datasetId) : datasetId; // an object: a one-off dataset (assistant query files)
  if (!found) throw new OwnerParamError(`Unknown download "${datasetId}"`);
  const picked = columns?.length ? { ...found, columns: pickColumns(found, columns) } : found;
  const kept = hide?.length ? picked.columns.filter((c) => !hide.includes(c.key)) : picked.columns;
  const dataset = kept.length && kept.length < picked.columns.length ? { ...picked, columns: kept } : picked;
  const max = Math.min(dataset.maxRows || 100_000, limit || Infinity);

  const rows = [];
  let truncated = false;
  for await (const row of await dataset.query(filters, ctx)) {
    if (rows.length >= max) { truncated = true; break; }
    rows.push(row);
  }

  const type = format === "csv" || rows.length > CSV_ABOVE ? "csv" : "xlsx";
  const { preset, from, to, branch, compare, ...own } = filters;
  const used = [`Branch: ${branchLabel(branch)}`, ...Object.entries(own).filter(([, v]) => !blank(v)).map(([k, v]) => `${k}: ${v}`)];
  const dated = (dataset.filters || []).some((f) => f.startsWith("period")) && from;
  const about = [
    ["Download", dataset.title],
    ["What it is", dataset.description],
    ["Period", dated ? `${from} to ${to} (IST)` : "As of now"],
    ["Filters", used.join(" · ")],
    ["Books", booksLabel(ctx.entity)],
    ["Generated (IST)", formatDateTime(new Date())],
    ["Generated by", ctx.actor?.name || ctx.actor?.email || ""],
    ["Rows", rows.length],
    ...(truncated ? [["Note", `Truncated at ${max.toLocaleString("en-IN")} rows. Choose a shorter period for the rest.`]] : []),
  ];
  const name = [dataset.title, booksLabel(ctx.entity).replace(/ /g, ""), dated ? `${from}_to_${to}` : "as_of_now"].join("_");
  return {
    buffer: type === "csv" ? toCsv(dataset, rows) : toXlsx(dataset, rows, about),
    fileName: `${name.replace(/[^\w .-]+/g, " ").replace(/ +/g, " ")}.${type}`,
    contentType: type === "csv" ? "text/csv; charset=utf-8" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    format: type,
    rowCount: rows.length,
    truncated,
  };
}

// The file as a download. Streamed: a plain response body over 4.5 MB is refused by Vercel.
export function fileResponse(file, fileName = file.fileName) {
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
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "no-store",
      "X-Row-Count": String(file.rowCount),
      "X-Truncated": file.truncated ? "1" : "0",
    },
  });
}
