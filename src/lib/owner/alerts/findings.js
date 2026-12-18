// Pure parts of the alerts engine: rows → findings, and stored alerts + new findings → writes.
// No database here, so every rule's aggregation and the open / snooze / resolve logic are unit-tested.
import { AsyncLocalStorage } from "node:async_hooks";
import { entityOfRow } from "@/lib/entities";
import { NO_BRANCH } from "@/lib/owner/filters";

export const SEVERITIES = ["info", "warning", "critical"];
export const ITEM_CAP = 50;
export const DAY = 86_400_000;

/*
 * Item-level acknowledgement. The runner runs each rule inside ackContext.run({ acked, seen }):
 * groupFindings records every row's item key in seen (all matches, not only the first 50) and drops
 * acked rows BEFORE build, so titles, counts and amounts cover new items only. Direct findings carry
 * itemKey(s); the runner drops one whose keys are all acked (dropAcked).
 */
export const ackContext = new AsyncLocalStorage();
export const dropAcked = (found, acked) => found.filter((f) => !f.itemKeys?.length || !f.itemKeys.every((k) => acked.has(k)));
// Acks whose item no longer matches: deleted, so the problem alerts again if it comes back.
export const staleAcks = (ackedKeys, seen) => [...ackedKeys].filter((k) => !seen.has(k));
// Resolve: ack the alert's current items. Reopen: remove those acks.
export function ackOps(action, alert, by, now = new Date()) {
  const keys = alert.itemKeys || [];
  if (action === "resolve") return { upsert: keys.map((itemKey) => ({ ruleId: alert.ruleId, itemKey, ackedAt: now, reason: "resolved", by })), remove: [] };
  if (action === "reopen") return { upsert: [], remove: keys };
  return { upsert: [], remove: [] };
}

const money = (n) => Math.round((n || 0) * 100) / 100;
export const rupees = (n) => `₹${Math.round(n || 0).toLocaleString("en-IN")}`;
export const groupBy = (list, keyOf) => list.reduce((m, x) => m.set(keyOf(x), [...(m.get(keyOf(x)) || []), x]), new Map());
export const plural = (n, one, many = `${one}s`) => `${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;

// A scope label as a ?branch= value: rules label rows with no branch "No branch" → the "No branch recorded" filter.
export const branchParam = (label) => (label === "No branch" ? NO_BRANCH : label);

// Books of a row: { branch, date } → RYAN | LADOLCE (entities.js rules, cutover included).
export const booksOf = (branch, date) => entityOfRow({ branch: branch || null, date: date || null });

/*
 * Rows → one finding per scope. rows: anything; scopeOf(row) → "branch:Delhi" | "company" | … (null
 * drops the row); keyOf(row) → the item's stable key ("patient:<id>"); booksOf(row) → RYAN | LADOLCE |
 * SHARED; build(rows, { scope, entity, label }) → { title, detail, count?, amount?, href, items,
 * severity? } or null (no finding for this group). One finding per scope (Mumbai is one alert, not one
 * per books): its entity is the rows' books when they agree, else SHARED; each item is tagged with its
 * books (matched on "type:id"), and booksCount gives the split.
 */
const itemRef = (key) => key.split(":").slice(0, 2).join(":");
export function groupFindings(rule, rows, { scopeOf, keyOf, booksOf: books = () => "SHARED", build }) {
  const run = ackContext.getStore();
  const groups = new Map();
  for (const row of rows) {
    const scope = scopeOf(row);
    if (!scope) continue;
    const key = keyOf ? String(keyOf(row)) : null;
    if (key) {
      run?.seen.add(key);
      if (run?.acked.has(key)) continue;
    }
    const entity = books(row) || "SHARED";
    if (!groups.has(scope)) groups.set(scope, { rows: [], keys: [], booksOfItem: new Map(), booksCount: {} });
    const g = groups.get(scope);
    g.rows.push(row);
    g.booksCount[entity] = (g.booksCount[entity] || 0) + 1;
    if (key) { g.keys.push(key); g.booksOfItem.set(itemRef(key), entity); }
  }
  const out = [];
  for (const [scope, g] of groups) {
    const label = scope.includes(":") ? scope.slice(scope.indexOf(":") + 1) : "";
    const kinds = Object.keys(g.booksCount);
    const entity = kinds.length === 1 ? kinds[0] : "SHARED";
    const f = build(g.rows, { scope, entity, label });
    if (!f) continue;
    const items = (f.items || []).map((it) => ({ ...it, books: g.booksOfItem.get(`${it.type}:${it.id}`) || entity }));
    out.push(finding(rule, { ...f, items, scope, entity, count: f.count ?? g.rows.length, itemKeys: g.keys, booksCount: kinds.length > 1 ? g.booksCount : null }));
  }
  return out;
}

// A finding in its stored shape. itemKey (one) / itemKeys (all, uncapped): the items it stands for.
export function finding(rule, { scope = "company", entity = "SHARED", severity, title, detail = "", count = 0, amount = null, href = "", items = [], itemKey, itemKeys, booksCount = null }) {
  return {
    key: `${rule.id}:${scope}`,
    ruleId: rule.id, department: rule.department, scope, entity,
    severity: SEVERITIES.includes(severity) ? severity : rule.defaultSeverity,
    title, detail, count, amount: amount == null ? null : money(amount), href,
    items: items.slice(0, ITEM_CAP),
    itemKeys: itemKeys || (itemKey ? [String(itemKey)] : []),
    booksCount,
  };
}

const CONTENT = ["ruleId", "department", "scope", "entity", "severity", "title", "detail", "count", "amount", "href", "items", "itemKeys", "booksCount"];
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
    // Resolved items are acked and never reach a finding, so a finding here is a new problem (or one that came back).
    if (a.status === "resolved") Object.assign(set, { status: "open", autoResolved: false, resolvedAt: null, firstSeenAt: now, note: a.autoResolved ? "" : "New items since it was resolved" });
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
