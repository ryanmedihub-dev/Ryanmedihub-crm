// Pure parts of the alerts engine: rows → findings, and stored alerts + new findings → writes.
// No database here, so every rule's aggregation and the open / snooze / resolve logic are unit-tested.
import { entityOfRow } from "@/lib/entities";

export const SEVERITIES = ["info", "warning", "critical"];
export const ITEM_CAP = 50;
export const DAY = 86_400_000;
export const REOPEN_AFTER_MS = DAY; // a person's "resolve" holds 24 h; still true after that → reopened

const money = (n) => Math.round((n || 0) * 100) / 100;
export const rupees = (n) => `₹${Math.round(n || 0).toLocaleString("en-IN")}`;
export const groupBy = (list, keyOf) => list.reduce((m, x) => m.set(keyOf(x), [...(m.get(keyOf(x)) || []), x]), new Map());
export const plural = (n, one, many = `${one}s`) => `${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;

// Books of a row: { branch, date } → RYAN | LADOLCE (entities.js rules, cutover included).
export const booksOf = (branch, date) => entityOfRow({ branch: branch || null, date: date || null });

/*
 * Rows → one finding per (scope, books). rows: anything; scopeOf(row) → "branch:Delhi" | "company" | …
 * (null drops the row); booksOf(row) → RYAN | LADOLCE | SHARED; build(rows, { scope, entity, label })
 * → { title, detail, count?, amount?, href, items, severity? } or null (no finding for this group).
 * key = ruleId:scope, with "@LADOLCE" when a scope's rows are La Dolce's (a Mumbai finding can be split
 * into Ryan's pre-cutover rows and La Dolce's).
 */
export function groupFindings(rule, rows, { scopeOf, booksOf: books = () => "SHARED", build }) {
  const groups = new Map();
  for (const row of rows) {
    const scope = scopeOf(row);
    if (!scope) continue;
    const entity = books(row) || "SHARED";
    const k = `${scope}|${entity}`;
    if (!groups.has(k)) groups.set(k, { scope, entity, rows: [] });
    groups.get(k).rows.push(row);
  }
  const out = [];
  for (const { scope, entity, rows: list } of groups.values()) {
    const label = scope.includes(":") ? scope.slice(scope.indexOf(":") + 1) : "";
    const f = build(list, { scope, entity, label });
    if (!f) continue;
    out.push(finding(rule, { ...f, scope, entity, count: f.count ?? list.length }));
  }
  return out;
}

// A finding in its stored shape.
export function finding(rule, { scope = "company", entity = "SHARED", severity, title, detail = "", count = 0, amount = null, href = "", items = [] }) {
  return {
    key: `${rule.id}:${scope}${entity === "LADOLCE" ? "@LADOLCE" : ""}`,
    ruleId: rule.id, department: rule.department, scope, entity,
    severity: SEVERITIES.includes(severity) ? severity : rule.defaultSeverity,
    title, detail, count, amount: amount == null ? null : money(amount), href,
    items: items.slice(0, ITEM_CAP),
  };
}

const CONTENT = ["ruleId", "department", "scope", "entity", "severity", "title", "detail", "count", "amount", "href", "items"];
const content = (f) => Object.fromEntries(CONTENT.map((k) => [k, f[k]]));

/*
 * existing: stored alerts of the rules that ran (any status). findings: their new findings.
 * okRules: ids of rules that ran without error (only their missing alerts are auto-resolved).
 * → { inserts: [doc], updates: [{ id, set }] }
 */
export function reconcile(existing, findings, okRules, now = new Date()) {
  const byKey = new Map(existing.map((a) => [a.key, a]));
  const seen = new Set();
  const inserts = [], updates = [];
  for (const f of findings) {
    seen.add(f.key);
    const a = byKey.get(f.key);
    const set = { ...content(f), lastSeenAt: now };
    if (!a) {
      inserts.push({ key: f.key, ...set, status: "open", autoResolved: false, firstSeenAt: now });
      continue;
    }
    if (a.status === "snoozed" && a.snoozedUntil && new Date(a.snoozedUntil) <= now) Object.assign(set, { status: "open", snoozedUntil: null });
    if (a.status === "resolved") {
      if (a.autoResolved) Object.assign(set, { status: "open", autoResolved: false, resolvedAt: null, firstSeenAt: now, note: "" }); // it came back
      else if (!a.resolvedAt || now - new Date(a.resolvedAt) >= REOPEN_AFTER_MS) Object.assign(set, { status: "open", resolvedAt: null, note: "Still happening" });
    }
    updates.push({ id: a._id, set });
  }
  const ok = new Set(okRules);
  for (const a of existing) {
    if (a.status === "open" && ok.has(a.ruleId) && !seen.has(a.key)) updates.push({ id: a._id, set: { status: "resolved", autoResolved: true, resolvedAt: now } });
  }
  return { inserts, updates };
}

// Effective rule: defaults + overrides ({ muted, severity, settings }) from Settings (part 04).
export function effectiveRule(rule, override = {}) {
  return {
    ...rule,
    muted: !!override.muted,
    severityOverride: SEVERITIES.includes(override.severity) ? override.severity : null,
    settings: { ...rule.settings, ...(override.settings || {}) },
  };
}

// Books shown to the active books: Combined = all; Ryan = Ryan + shared; La Dolce = La Dolce + shared.
export const booksFilter = (entity) => (entity === "RYAN" || entity === "LADOLCE" ? { entity: { $in: [entity, "SHARED"] } } : {});
