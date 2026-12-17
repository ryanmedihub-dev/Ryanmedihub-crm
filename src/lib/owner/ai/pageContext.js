// The page the owner asks from (page assistant, part 02): validated from the request, then written
// into the system prompt. Everything here comes from the browser, so it is checked against nav.js and
// kept short; the numbers in answers still come from tools.
import { DEFINITIONS } from "@/lib/owner/definitions";
import { parseOwnerFilters } from "@/lib/owner/filters";
import { RECORD_TYPES, findNav } from "@/lib/owner/nav";
import { OwnerParamError } from "@/lib/owner/params";
import { PRESETS } from "@/lib/owner/periods";

const FIELDS = ["route", "filters", "record", "visible"];
const ALERT_DEPARTMENTS = ["clinic", "surgery", "sales", "marketing", "finance", "collab", "people", "inventory"];
const ID = /^[\w.@:-][\w.@: -]{0,63}$/; // spaces: a team leader's name
const text = (v, max) => String(v ?? "").replace(/[\r\n\t]+/g, " ").trim().slice(0, max);
const bad = (msg) => { throw new OwnerParamError(`pageContext: ${msg}`); };
const only = (obj, keys, what) => {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) bad(`${what} must be an object`);
  const extra = Object.keys(obj).filter((k) => !keys.includes(k));
  if (extra.length) bad(`unknown field ${what === "pageContext" ? "" : `${what}.`}${extra[0]}`);
};

/*
 * raw: { route, filters?: { preset, from, to, branch, compare }, record?: { type, id, label }, visible?: [{ label, value }] }
 * → { route, pattern, department, page, title, summary, tools, definitions, filters, record, visible } | null (no context).
 */
export function parsePageContext(raw, { now = new Date() } = {}) {
  if (raw == null) return null;
  only(raw, FIELDS, "pageContext");
  const route = text(raw.route, 200);
  if (!/^\/owner(\/[\w%.-]+)*$/.test(route)) bad("route is not an owner page");
  const hit = findNav(route);
  if (!hit || (hit.extra.length && !hit.detail)) bad(`unknown page ${route}`);

  let record = null;
  if (raw.record != null) {
    only(raw.record, ["type", "id", "label"], "record");
    if (!hit.detail) bad("this page has no record");
    if (!RECORD_TYPES[raw.record.type]) bad(`unknown record type ${text(raw.record.type, 30)}`);
    if (!ID.test(String(raw.record.id ?? ""))) bad("record id is not valid");
    record = { type: raw.record.type, id: String(raw.record.id), label: text(raw.record.label, 80) };
  }

  const f = raw.filters ?? {};
  only(f, ["preset", "from", "to", "branch", "compare"], "filters");
  const params = new URLSearchParams();
  for (const k of ["preset", "from", "to", "branch"]) if (f[k]) params.set(k, text(f[k], 20));
  if (f.compare === false || f.compare === "0") params.set("compare", "0");
  const { preset, from, to, branch, compare } = parseOwnerFilters(params, { now });

  if (raw.visible != null && !Array.isArray(raw.visible)) bad("visible must be a list");
  const visible = (raw.visible || []).slice(0, 12).map((v) => ({ label: text(v?.label, 60), value: text(v?.value, 40) })).filter((v) => v.label && v.value);

  const a = hit.detail?.assistant || hit.assistant || {};
  const pageLabel = hit.page.href === hit.dept.href ? "Overview" : hit.page.label;
  return {
    route,
    pattern: hit.detail ? `${hit.page.href}/[id]` : hit.page.href,
    department: hit.dept.id,
    page: hit.detail ? `${hit.page.href.split("/").pop()}-detail` : hit.page.href === hit.dept.href ? "overview" : hit.page.href.split("/").pop(),
    title: [hit.dept.label, pageLabel !== hit.dept.label && pageLabel, hit.detail && (record?.label || hit.detail.title)].filter(Boolean).join(" › "),
    summary: a.summary || hit.page.description || "",
    tools: a.metrics || [],
    definitions: (a.definitions || []).filter((k) => DEFINITIONS[k]),
    suggestions: a.suggestions || [],
    filters: { preset, from, to, branch, compare },
    record,
    visible,
  };
}

// What the activity log keeps: where it was asked, never the values on screen.
export const logPageContext = (pc, mode) => (pc ? { route: pc.route, pattern: pc.pattern, recordType: pc.record?.type || null, recordId: pc.record?.id || null, mode } : mode === "explain" ? { mode } : null);

const presetLabel = (id) => PRESETS.find((p) => p.id === id)?.label || "Custom range";

// The "Where the owner is" block of the system prompt.
export function contextBlock(pc, mode = "ask") {
  if (!pc) return "";
  const { filters: f, record: r } = pc;
  const recordTool = r && RECORD_TYPES[r.type]?.tool, recordArg = RECORD_TYPES[r?.type]?.arg || "id";
  const lines = [
    "## Where the owner is",
    `Page: ${pc.title} (${pc.route}). ${pc.summary}`,
    `Filters on the page: ${presetLabel(f.preset)}, ${f.from} to ${f.to}; branch ${f.branch}${f.compare ? "; comparing with the period before" : ""}.`,
    r && `Open record: ${RECORD_TYPES[r.type].label} "${r.label || r.id}", id ${r.id}.${recordTool ? ` Read it with ${recordTool.replace(/\./g, "_")} (${recordArg}: "${r.id}").` : " No tool reads this record by id yet: use the list tools or query_data filtered to it."}`,
    pc.tools.length && `Tools that fit this page: ${pc.tools.map((t) => t.replace(/\./g, "_")).join(", ")}.`,
    pc.definitions.length && `Figures on this page:\n${pc.definitions.map((k) => `- ${DEFINITIONS[k].label}: ${DEFINITIONS[k].short}`).join("\n")}`,
    pc.visible.length && `Values on screen now (only to explain what the owner sees; answer with tool figures): ${pc.visible.map((v) => `${v.label} = ${v.value}`).join("; ")}.`,
    "- \"this\", \"yeh\", \"is page\", \"iska\", \"inke\" refer to this page or record.",
    "- Use the page's filters (period and branch) unless the owner names another period or branch.",
    ALERT_DEPARTMENTS.includes(pc.department) && `- "What needs attention here?": call alerts_list with department "${pc.department}".`,
  ];
  if (mode === "explain") {
    lines.push(
      "## Explain this page",
      "The owner tapped \"Explain this page\". Explain, in at most ~250 words: what the page shows, what each figure means (from the glossary above), how to use the filters and click through to details, and 3 useful things to check here. Call tools only if a number is needed to make a point. Reply in Hinglish unless the owner wrote in another language.",
    );
  }
  return lines.filter(Boolean).join("\n");
}
