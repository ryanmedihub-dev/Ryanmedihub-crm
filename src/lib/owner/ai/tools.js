// The assistant's tools: every AI metric of the registry, plus describe / query / export / dates.
// The model chooses; these compute. makeDispatcher runs one call and returns the text the model sees.
import { describe } from "@/lib/owner/ai/dataCatalog";
import { EXPORT_QUERY_ROWS, TOOL_CHARS, TOOL_ROWS, TOOL_TIMEOUT_MS } from "@/lib/owner/ai/limits";
import { METRIC_REDACTED, redact, runQuery, validatePipeline } from "@/lib/owner/ai/queryData";
import { countRows, pickColumns } from "@/lib/owner/export";
import { addDays, isDayKey, resolvePreset } from "@/lib/owner/periods";
import { OwnerParamError, getDataset, listDatasets, listMetrics, runMetric } from "@/lib/owner/registry";
import { toISTDateKey } from "@/lib/dates";

export const toolName = (id) => id.replace(/\./g, "_");
const DATES = "Dates are IST, inclusive (YYYY-MM-DD).";
const obj = (properties, required = []) => ({ type: "object", properties, required, additionalProperties: false });

const forAi = (d) => d && !d.id.startsWith("debug") && d.department !== "tools";
const DATASET_LIST = () => listDatasets().filter(forAi).map((d) => `${d.id} (${d.title})`).join("; ");

export function buildTools({ freeform = true } = {}) {
  const metrics = listMetrics({ ai: true }).map((m) => ({
    type: "function", name: toolName(m.id), strict: false,
    description: `${m.title}. ${m.description} ${DATES}`.slice(0, 1024),
    parameters: m.params,
  }));
  const extra = [
    {
      type: "function", name: "export_dataset", strict: false,
      description: `Make an Excel file of a download for the user (stored as a link; the file is built when opened). Use for lists longer than ~15 rows. Datasets: ${DATASET_LIST()}`.slice(0, 4000),
      parameters: obj({ dataset: { type: "string" }, from: { type: "string" }, to: { type: "string" }, branch: { type: "string" }, filters: { type: "object", description: "The dataset's own filters, e.g. {\"status\":\"Selected\"}" }, columns: { type: "array", items: { type: "string" }, description: "Column keys to keep; omit for all" }, title: { type: "string" } }, ["dataset"]),
    },
    {
      type: "function", name: "resolve_dates", strict: false,
      description: "Turn a period phrase (English / Hindi / Hinglish, e.g. 'last week', 'pichle mahine', 'is saal') into { from, to } IST days.",
      parameters: obj({ phrase: { type: "string" } }, ["phrase"]),
    },
  ];
  const free = freeform ? [
    {
      type: "function", name: "describe_data", strict: false,
      description: "Fields (with meanings) of a collection, before writing a query_data pipeline. Collections: transactions, patients, employees, payables, receivables, advances, borrowings, accounttransfers, suspenseentries, stocks, vendors, collabcases, collabsettlements, interviewers, onboardings, leads, campaignleads, adspends, adcampaigns.",
      parameters: obj({ collection: { type: "string" } }, ["collection"]),
    },
    {
      type: "function", name: "query_data", strict: false,
      description: "Read-only MongoDB aggregation for questions no other tool answers. pipeline_json is a JSON array (≤ 15 stages: $match $group $project $addFields $set $unset $sort $limit $skip $count $unwind $lookup $facet $bucket $sortByCount $replaceRoot). Dates as {\"$date\":\"2026-11-30T18:30:00Z\"} (IST midnight = 18:30Z the day before), ids as {\"$oid\":\"…\"}. Books are applied for you. Max 200 rows back.",
      parameters: obj({ collection: { type: "string" }, pipeline_json: { type: "string" }, purpose: { type: "string" } }, ["collection", "pipeline_json"]),
    },
    {
      type: "function", name: "export_query", strict: false,
      description: "Excel file of a query_data pipeline's result (up to 50,000 rows), for long lists.",
      parameters: obj({ collection: { type: "string" }, pipeline_json: { type: "string" }, title: { type: "string" } }, ["collection", "pipeline_json", "title"]),
    },
  ] : [];
  return [...metrics, ...extra, ...free];
}

// Period phrases → days. Best effort; null when not understood.
export function resolveDates(phrase, now = new Date()) {
  const p = String(phrase || "").toLowerCase();
  const today = toISTDateKey(now);
  const preset = (id, label) => ({ ...resolvePreset(id, now), label });
  const dow = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
  const n = p.match(/(\d+)\s*(din|days?|दिन)/);
  if (/\b(aaj|today)\b|आज/.test(p)) return preset("today", "Today");
  if (/\b(yesterday|kal)\b|कल/.test(p)) return preset("yesterday", "Yesterday");
  if (n) return { from: addDays(today, 1 - Number(n[1])), to: today, label: `Last ${n[1]} days` };
  if (/(last|pichh?le|पिछले)\s*(week|hafte|हफ्ते)/.test(p)) return { from: addDays(today, -dow - 7), to: addDays(today, -dow - 1), label: "Last week (Mon–Sun)" };
  if (/(this|is)\s*(week|hafte)|इस हफ्ते/.test(p)) return { from: addDays(today, -dow), to: today, label: "This week" };
  if (/(last|pichh?le|पिछले)\s*(month|mahine|महीने)/.test(p)) return preset("lastMonth", "Last month");
  if (/(this|is)\s*(month|mahine)|इस महीने/.test(p)) return preset("thisMonth", "This month");
  if (/(financial year|\bfy\b|vitt)/.test(p)) {
    const y = Number(today.slice(0, 4)) - (Number(today.slice(5, 7)) < 4 ? 1 : 0);
    return { from: `${y}-04-01`, to: today, label: `Financial year ${y}–${String(y + 1).slice(2)}` };
  }
  if (/(this|is)\s*(year|saal)|इस साल/.test(p)) return preset("thisYear", "This year");
  return null;
}

// Arrays → the first TOOL_ROWS (+ <key>TotalRows, truncated, hint); fewer rows while the text is over
// TOOL_CHARS, so the model always gets whole JSON with the totals that follow the rows.
export function capOutput(result) {
  let rows = 0;
  const cut = (v, max) => {
    if (Array.isArray(v)) {
      rows = Math.max(rows, v.length);
      return v.slice(0, max).map((x) => cut(x, max));
    }
    if (!v || typeof v !== "object" || v instanceof Date) return v;
    const out = {};
    for (const [k, x] of Object.entries(v)) {
      out[k] = cut(x, max);
      if (Array.isArray(x) && x.length > max) {
        const total = k === "rows" ? "totalRows" : `${k}TotalRows`;
        Object.assign(out, { [total]: v[total] ?? x.length, truncated: true, hint: "Only the first rows are shown: use export_dataset for the full list." });
      }
    }
    return out;
  };
  const value = Array.isArray(result) ? { rows: result, totalRows: result.length } : result;
  for (const max of [TOOL_ROWS, 25, 12, 6]) {
    const text = JSON.stringify(cut(value, max));
    if (text.length <= TOOL_CHARS) return { text, rows };
  }
  return { text: JSON.stringify({ error: "The result was too long to show. Ask for fewer rows or a shorter period, or use export_dataset." }), rows };
}

function withTimeout(p, ms) {
  let timer;
  const late = new Promise((_, no) => { timer = setTimeout(() => no(new OwnerParamError("This took too long; try a shorter period or a simpler question.")), ms); });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}
const readable = (e) => (e instanceof OwnerParamError || e?.constructor?.name === "QueryError" ? e.message : "The tool failed.");

/*
 * ctx: { entity, actor }. saveFile(doc) → id (stores an OwnerAiFile). trace: array the calls are
 * recorded in. files: array the made files are added to. now: Date (tests).
 */
export function makeDispatcher(ctx, { saveFile, trace = [], files = [], now = () => new Date(), freeform = true } = {}) {
  const byName = new Map(listMetrics({ ai: true }).map((m) => [toolName(m.id), m.id]));
  const handlers = {
    describe_data: ({ collection }) => describe(collection),
    query_data: (a) => runQuery(a, ctx),
    resolve_dates: ({ phrase }) => resolveDates(phrase, now()) || { error: "Couldn't read that period. Use from / to as YYYY-MM-DD." },
    export_dataset: async ({ dataset, from, to, branch = "All", filters = {}, columns, title }) => {
      const d = getDataset(dataset);
      if (!forAi(d)) throw new OwnerParamError(`Unknown dataset "${dataset}". Datasets: ${DATASET_LIST()}`);
      if (columns?.length) pickColumns(d, columns);
      for (const [k, v] of [["from", from], ["to", to]]) if (v && !isDayKey(v)) throw new OwnerParamError(`${k} must be YYYY-MM-DD`);
      const params = { ...filters, ...(from && { from }), ...(to && { to }), branch };
      const { count, capped } = await countRows(dataset, params, ctx);
      const name = title || d.title;
      const id = await saveFile({ kind: "dataset", dataset, filters: params, columns: columns || [], entity: ctx.entity, title: name, rows: count });
      const file = { fileId: String(id), fileName: `${name}.xlsx`, rows: count, truncated: capped };
      files.push(file);
      return file;
    },
    export_query: async ({ collection, pipeline_json: pipelineJson, title }) => {
      validatePipeline(collection, pipelineJson, { entity: ctx.entity, limit: EXPORT_QUERY_ROWS });
      const { rowCount, truncated } = await runQuery({ collection, pipeline_json: pipelineJson }, ctx, { limit: EXPORT_QUERY_ROWS });
      const id = await saveFile({ kind: "query", sourceCollection: collection, pipelineJson, entity: ctx.entity, title, rows: rowCount });
      const file = { fileId: String(id), fileName: `${title}.xlsx`, rows: rowCount, truncated };
      files.push(file);
      return file;
    },
  };
  const allowed = new Set([...byName.keys(), "resolve_dates", "export_dataset", ...(freeform ? ["describe_data", "query_data", "export_query"] : [])]);

  return async function dispatch(name, argsJson) {
    const started = Date.now();
    let args = {};
    const entry = { name, args: null, ms: 0, rows: 0, error: null };
    try {
      args = argsJson ? JSON.parse(argsJson) : {};
      entry.args = args;
      if (!allowed.has(name)) throw new OwnerParamError(`Unknown tool ${name}`);
      const result = redact(await withTimeout(byName.has(name) ? runMetric(byName.get(name), args, ctx, { maxRows: TOOL_ROWS }) : handlers[name](args), TOOL_TIMEOUT_MS), METRIC_REDACTED); // medical data and documents never reach the model
      const { text, rows } = capOutput(result);
      entry.rows = rows;
      return text;
    } catch (e) {
      if (!(e instanceof OwnerParamError) && e?.constructor?.name !== "QueryError" && !(e instanceof SyntaxError)) console.error(`[owner-ai] tool ${name}`, e);
      entry.error = e instanceof SyntaxError ? "Arguments were not valid JSON" : readable(e);
      return JSON.stringify({ error: entry.error });
    } finally {
      entry.ms = Date.now() - started;
      trace.push(entry);
    }
  };
}
