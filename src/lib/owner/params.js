// Validator for metric params: the JSON-Schema subset the metrics use (type, enum, required,
// minimum / maximum, pattern, items, additionalProperties). The same schema describes the AI tool.
export class OwnerParamError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
    this.name = "OwnerParamError";
  }
}

const typeOf = (v) => (Array.isArray(v) ? "array" : v === null ? "null" : Number.isInteger(v) ? "integer" : typeof v);

function check(schema, value, path) {
  const type = typeOf(value);
  const allowed = [].concat(schema.type || []);
  if (allowed.length && !allowed.includes(type) && !(type === "integer" && allowed.includes("number"))) {
    throw new OwnerParamError(`${path} must be ${allowed.join(" or ")}`);
  }
  if (schema.enum && !schema.enum.includes(value)) throw new OwnerParamError(`${path} must be one of: ${schema.enum.join(", ")}`);
  if (type === "number" || type === "integer") {
    if (schema.minimum !== undefined && value < schema.minimum) throw new OwnerParamError(`${path} must be at least ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) throw new OwnerParamError(`${path} must be at most ${schema.maximum}`);
  }
  if (type === "string" && schema.pattern && !new RegExp(schema.pattern).test(value)) {
    throw new OwnerParamError(`${path} is not valid${schema.description ? ` (${schema.description})` : ""}`);
  }
  if (type === "array" && schema.items) value.forEach((v, i) => check(schema.items, v, `${path}[${i}]`));
  if (type === "object" && schema.properties) validateParams(schema, value, `${path}.`);
}

// Returns the params without empty values; throws OwnerParamError with a message people can read.
export function validateParams(schema, params, prefix = "") {
  const out = Object.fromEntries(Object.entries(params || {}).filter(([, v]) => v !== undefined && v !== null && v !== ""));
  const props = schema?.properties || {};
  for (const k of schema?.required || []) if (!(k in out)) throw new OwnerParamError(`${prefix}${k} is required`);
  for (const [k, v] of Object.entries(out)) {
    if (Object.hasOwn(props, k)) check(props[k], v, prefix + k);
    else if (schema?.additionalProperties === false) throw new OwnerParamError(`${prefix}${k} is not a known parameter`);
  }
  return out;
}

// Shared schema pieces.
const DAY = "^\\d{4}-\\d{2}-\\d{2}$";
export const PERIOD_PROPS = {
  from: { type: "string", pattern: DAY, description: "YYYY-MM-DD (IST), inclusive" },
  to: { type: "string", pattern: DAY, description: "YYYY-MM-DD (IST), inclusive" },
};
export const BRANCH_PROP = { branch: { type: "string", description: 'A branch name, "MAIN" (main branches), "COLLAB" (partner cities), "__none__" (records with no branch recorded; not for P&L / cash figures) or "All" (default)' } };
// Paging of a table. A metric adds its own `sort` enum.
export const LIST_PROPS = {
  page: { type: "integer", minimum: 1 },
  pageSize: { type: "integer", minimum: 1, maximum: 200 },
  dir: { type: "string", enum: ["asc", "desc"] },
};
