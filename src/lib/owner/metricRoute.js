// A GET route that runs one metric. Its params come from the page filters (from, to, branch), the
// query string and the path, read by the metric's own schema; other query params are ignored.
import { ownerRoute } from "@/lib/owner/route";
import { getMetric, runMetric } from "@/lib/owner/registry";

const coerce = (schema, v) => {
  if (typeof v !== "string") return v;
  if (schema.type === "integer" || schema.type === "number") return v.trim() === "" ? undefined : Number(v);
  if (schema.type === "boolean") return v === "1" || v === "true";
  return v;
};

export const metricRoute = (id, opts) =>
  ownerRoute(({ filters, query, params, ctx }) => {
    const props = getMetric(id).params.properties;
    const given = { ...query, from: filters.from, to: filters.to, branch: filters.branch, ...params };
    return runMetric(id, Object.fromEntries(Object.entries(props).map(([k, s]) => [k, coerce(s, given[k])])), ctx);
  }, opts);
