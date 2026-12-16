// query_data: a read-only, allowlisted, bounded aggregation the assistant may run when no metric
// answers. validatePipeline / redact are pure (tested in queryData.test.mjs); runQuery runs it.
import mongoose from "mongoose";
import { ENTITY_DATE_FIELD } from "@/lib/entities";
import { CATALOG, REDACTED } from "@/lib/owner/ai/dataCatalog";
import { QUERY_MS, QUERY_ROWS, QUERY_STAGES } from "@/lib/owner/ai/limits";
import { withBooks } from "@/lib/owner/matches";

export const ALLOWED_STAGES = ["$match", "$group", "$project", "$addFields", "$set", "$unset", "$sort", "$limit", "$skip", "$count", "$unwind", "$lookup", "$facet", "$bucket", "$sortByCount", "$replaceRoot"];
export const DENIED = ["$where", "$function", "$accumulator", "$out", "$merge", "$unionWith", "$graphLookup", "$documents", "$currentOp", "$listSessions", "$planCacheStats", "$collStats", "$indexStats"];
const REDACTED_REF = new RegExp(`(^|\\.)(${REDACTED.join("|")})(\\.|$)`);

export class QueryError extends Error {}
const fail = (m) => { throw new QueryError(m); };

// Extended JSON → BSON: {"$date": "..."} → Date, {"$oid": "..."} → ObjectId; other $-wrappers refused.
function revive(v) {
  if (Array.isArray(v)) return v.map(revive);
  if (!v || typeof v !== "object") return v;
  const keys = Object.keys(v);
  if (keys.length === 1 && keys[0] === "$date") {
    const d = new Date(typeof v.$date === "object" && v.$date?.$numberLong ? Number(v.$date.$numberLong) : v.$date);
    return Number.isNaN(d.getTime()) ? fail(`Bad $date: ${JSON.stringify(v.$date)}`) : d;
  }
  if (keys.length === 1 && keys[0] === "$oid") return mongoose.isValidObjectId(v.$oid) ? new mongoose.Types.ObjectId(v.$oid) : fail(`Bad $oid: ${v.$oid}`);
  if (keys.length === 1 && /^\$(numberLong|numberInt|numberDouble|numberDecimal|binary|regularExpression|timestamp|symbol|code|minKey|maxKey|undefined|uuid)$/.test(keys[0])) fail(`Extended JSON ${keys[0]} is not supported; use plain numbers, $date or $oid`);
  return Object.fromEntries(keys.map((k) => [k, revive(v[k])]));
}

// Every key and every "$field" reference, anywhere: denied operators and redacted fields are refused.
function scan(v) {
  if (Array.isArray(v)) return v.forEach(scan);
  if (typeof v === "string") {
    if (v.startsWith("$") && REDACTED_REF.test(v.replace(/^\$+/, ""))) fail(`Field ${v} is not available`);
    return;
  }
  if (!v || typeof v !== "object" || v instanceof Date || v instanceof mongoose.Types.ObjectId) return;
  for (const [k, x] of Object.entries(v)) {
    if (DENIED.includes(k)) fail(`${k} is not allowed`);
    if (REDACTED_REF.test(k)) fail(`Field ${k} is not available`);
    scan(x);
  }
}

function checkStages(stages, depth = 0) {
  if (!Array.isArray(stages)) fail("The pipeline must be a JSON array of stages");
  if (stages.length > QUERY_STAGES) fail(`At most ${QUERY_STAGES} stages`);
  if (depth > 3) fail("Pipelines nest too deep");
  for (const stage of stages) {
    if (!stage || typeof stage !== "object" || Array.isArray(stage)) fail("Each stage must be an object like {\"$match\": {...}}");
    const keys = Object.keys(stage);
    if (keys.length !== 1) fail(`A stage has exactly one operator; got ${keys.join(", ") || "none"}`);
    const [op] = keys;
    if (DENIED.includes(op)) fail(`${op} is not allowed`);
    if (!ALLOWED_STAGES.includes(op)) fail(`Stage ${op} is not allowed. Allowed: ${ALLOWED_STAGES.join(" ")}`);
    const body = stage[op];
    if (op === "$lookup") {
      if (!CATALOG[body?.from]) fail(`$lookup from "${body?.from}" is not allowed. Allowed: ${Object.keys(CATALOG).join(", ")}`);
      if (body.pipeline) checkStages(body.pipeline, depth + 1);
    }
    if (op === "$facet") for (const sub of Object.values(body || {})) checkStages(sub, depth + 1);
  }
  scan(stages);
}

// Parse + check; returns the pipeline to run (books first, a final $limit last).
export function validatePipeline(collection, pipelineJson, { entity = "ALL", limit = QUERY_ROWS } = {}) {
  const c = CATALOG[collection];
  if (!c) fail(`Collection "${collection}" is not allowed. Allowed: ${Object.keys(CATALOG).join(", ")}`);
  let parsed;
  try {
    parsed = typeof pipelineJson === "string" ? JSON.parse(pipelineJson) : pipelineJson;
  } catch (e) {
    fail(`pipeline_json is not valid JSON: ${e.message}`);
  }
  checkStages(parsed);
  const stages = revive(parsed);
  const books = c.books ? [{ $match: withBooks(entity, {}, c.books[1], c.books[0]) }] : [];
  const last = stages.at(-1);
  const tail = last?.$limit && last.$limit <= limit ? [] : [{ $limit: limit }];
  return [...books.filter((s) => Object.keys(s.$match).length), ...stages, ...tail];
}

// Removes redacted keys at any depth (on the way out).
export function redact(v, keys = REDACTED) {
  if (Array.isArray(v)) return v.map((x) => redact(x, keys));
  if (!v || typeof v !== "object" || v instanceof Date || v instanceof mongoose.Types.ObjectId) return v;
  return Object.fromEntries(Object.entries(v).filter(([k]) => !keys.includes(k)).map(([k, x]) => [k, redact(x, keys)]));
}
// Metric results: the same, except "receipts", which there is money (cash receipts), not files.
export const METRIC_REDACTED = REDACTED.filter((k) => k !== "receipts");

export async function runQuery({ collection, pipeline_json: pipelineJson }, ctx, { limit = QUERY_ROWS } = {}) {
  const pipeline = validatePipeline(collection, pipelineJson, { entity: ctx.entity, limit: limit + 1 });
  const found = await mongoose.connection.db.collection(collection).aggregate(pipeline, { maxTimeMS: QUERY_MS, allowDiskUse: false }).toArray();
  const rows = redact(found.slice(0, limit));
  return { rows, rowCount: rows.length, truncated: found.length > limit };
}

// For tests: ENTITY_DATE_FIELD must know every books key the catalog uses.
export const booksKeysKnown = () => Object.values(CATALOG).every((c) => !c.books || ENTITY_DATE_FIELD[c.books[0]]);
