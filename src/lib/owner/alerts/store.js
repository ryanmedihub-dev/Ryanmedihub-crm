// Reading and acting on stored alerts (API, bell, alerts center, AI tool). Writes: alert state only.
import mongoose from "mongoose";
import OwnerAlert from "@/models/OwnerAlert";
import OwnerAlertAck from "@/models/OwnerAlertAck";
import OwnerSetting from "@/models/OwnerSetting";
import { escapeRegex } from "@/lib/escapeRegex";
import { SEVERITIES, ackOps, booksFilter } from "@/lib/owner/alerts/findings";
import { getRule } from "@/lib/owner/alerts/registry";
import { baselineInfo, lastRun } from "@/lib/owner/alerts/run";
import { OwnerParamError } from "@/lib/owner/params";

const STATUSES = ["open", "snoozed", "resolved"];
const SNOOZE_DAYS = [1, 3, 7];
const RANK = { critical: 3, warning: 2, info: 1 };
// "attention" = critical + warning: the bell, badges, strips and the Open tab. Info only in the Info tab.
export const ATTENTION = ["critical", "warning"];
// An alert's items for the active books (a Mumbai alert holds Ryan's and La Dolce's items).
const itemsFor = (items = [], entity) => (entity === "RYAN" || entity === "LADOLCE" ? items.filter((i) => !i.books || i.books === entity || i.books === "SHARED") : items);

const view = (a, { items = false } = {}) => ({
  id: String(a._id), key: a.key, ruleId: a.ruleId, department: a.department, scope: a.scope, severity: a.severity,
  title: a.title, detail: a.detail, count: a.count ?? 0, amount: a.amount ?? null, href: a.href || "", entity: a.entity,
  status: a.status, autoResolved: !!a.autoResolved, firstSeenAt: a.firstSeenAt, lastSeenAt: a.lastSeenAt, resolvedAt: a.resolvedAt || null,
  snoozedUntil: a.snoozedUntil || null, resolvedBy: a.resolvedBy?.name ? a.resolvedBy : null, note: a.note || "",
  itemCount: a.items?.length || 0, booksCount: a.booksCount || null, ...(items && { items: a.items || [], rule: ruleInfo(a.ruleId) }),
});
const ruleInfo = (id) => { const r = getRule(id); return r ? { id: r.id, title: r.title, description: r.description } : null; };

export function listMatch({ status = "open", department, severity, q, itemId }, entity) {
  if (status && !STATUSES.includes(status)) throw new OwnerParamError("Unknown status");
  if (severity && severity !== "attention" && !SEVERITIES.includes(severity)) throw new OwnerParamError("Unknown severity");
  return {
    ...booksFilter(entity),
    ...(status && { status }),
    ...(department && { department: String(department) }),
    ...(severity && { severity: severity === "attention" ? { $in: ATTENTION } : severity }),
    ...(itemId && { "items.id": String(itemId).slice(0, 64) }),
    ...(q && { $or: [{ title: { $regex: escapeRegex(String(q).slice(0, 80)), $options: "i" } }, { "items.label": { $regex: escapeRegex(String(q).slice(0, 80)), $options: "i" } }] }),
  };
}

// Counts of open alerts by department × severity, the newest 8, and the last run.
export async function summary(entity) {
  const match = { ...booksFilter(entity), status: "open" };
  const [counts, newest, run, baseline] = await Promise.all([
    OwnerAlert.aggregate([{ $match: match }, { $group: { _id: { d: "$department", s: "$severity" }, n: { $sum: 1 } } }]),
    OwnerAlert.find({ ...match, severity: { $in: ATTENTION } }).sort({ lastSeenAt: -1 }).limit(8).select("-items -itemKeys").lean(),
    lastRun(),
    baselineInfo(),
  ]);
  const byDepartment = {};
  for (const c of counts) (byDepartment[c._id.d] ||= { info: 0, warning: 0, critical: 0 })[c._id.s] = c.n;
  const total = { info: 0, warning: 0, critical: 0 };
  for (const d of Object.values(byDepartment)) for (const s of SEVERITIES) total[s] += d[s];
  return { byDepartment, total, badge: total.critical + total.warning, newest: newest.map((a) => view(a)), lastRunAt: run?.lastRunAt || null, lastRunMs: run?.ms ?? null, failedRules: (run?.rules || []).filter((r) => !r.ok), baselineAt: baseline?.at || null };
}

export async function list(p, entity, { page = 1, pageSize = 25 } = {}) {
  const match = listMatch(p, entity);
  const [rows, total] = await Promise.all([
    OwnerAlert.find(match).select("-items -itemKeys").lean(),
    OwnerAlert.countDocuments(match),
  ]);
  // Most severe first, then the newest (sorted here: severity is an enum, not a rank in Mongo).
  rows.sort((a, b) => RANK[b.severity] - RANK[a.severity] || new Date(b.lastSeenAt) - new Date(a.lastSeenAt));
  return { rows: rows.slice((page - 1) * pageSize, page * pageSize).map((a) => view(a)), total, page, pageSize };
}

const byId = (id) => {
  if (!mongoose.isValidObjectId(id)) throw new OwnerParamError("Alert not found", 404);
  return id;
};
export async function getAlert(id, entity) {
  const a = await OwnerAlert.findOne({ _id: byId(id), ...booksFilter(entity) }).select("-itemKeys").lean();
  if (!a) throw new OwnerParamError("Alert not found", 404);
  return view({ ...a, items: itemsFor(a.items, entity) }, { items: true });
}

// action: resolve | snooze (days 1/3/7) | reopen. actor: { name, email }.
export async function act(id, { action, days, note }, entity, actor, now = new Date()) {
  const text = String(note || "").trim().slice(0, 300);
  let set;
  if (action === "resolve") set = { status: "resolved", autoResolved: false, resolvedAt: now, resolvedBy: actor, note: text, snoozedUntil: null };
  else if (action === "snooze") {
    if (!SNOOZE_DAYS.includes(Number(days))) throw new OwnerParamError("Snooze for 1, 3 or 7 days");
    set = { status: "snoozed", snoozedUntil: new Date(now.getTime() + Number(days) * 86_400_000), note: text };
  } else if (action === "reopen") set = { status: "open", snoozedUntil: null, resolvedAt: null, autoResolved: false, note: text };
  else throw new OwnerParamError("action must be resolve, snooze or reopen");
  const a = await OwnerAlert.findOneAndUpdate({ _id: byId(id), ...booksFilter(entity) }, { $set: set }, { returnDocument: "after" }).lean();
  if (!a) throw new OwnerParamError("Alert not found", 404);
  // Resolve = "I've seen these items": ack them so only new ones alert. Reopen removes those acks.
  const { upsert, remove } = ackOps(action, a, actor, now);
  if (upsert.length) await OwnerAlertAck.bulkWrite(upsert.map((doc) => ({ updateOne: { filter: { ruleId: doc.ruleId, itemKey: doc.itemKey }, update: { $set: doc }, upsert: true } })), { ordered: false });
  if (remove.length) await OwnerAlertAck.deleteMany({ ruleId: a.ruleId, itemKey: { $in: remove } });
  return view({ ...a, items: itemsFor(a.items, entity) }, { items: true });
}

// POST /api/owner/alerts/baseline: "Start fresh" (owner / super-admin).
export async function startFresh(actor) {
  const { baselineAlerts } = await import("@/lib/owner/alerts/run");
  return baselineAlerts(actor, { apply: true });
}

// Settings (part 04 UI): { muted?, severity?, settings? } for one rule; null values remove an override.
export async function setRuleOverride(ruleId, patch, actor) {
  const rule = getRule(ruleId);
  if (!rule) throw new OwnerParamError("Unknown rule", 404);
  const doc = await OwnerSetting.findOne({ key: "alerts:rules" }).lean();
  const all = { ...(doc?.value || {}) };
  const cur = { ...(all[ruleId] || {}) };
  if ("muted" in patch) cur.muted = !!patch.muted;
  if ("severity" in patch) {
    if (patch.severity !== null && !SEVERITIES.includes(patch.severity)) throw new OwnerParamError("Unknown severity");
    cur.severity = patch.severity;
  }
  if ("settings" in patch) {
    const next = { ...(cur.settings || {}) };
    for (const [k, v] of Object.entries(patch.settings || {})) {
      if (!(k in rule.settings)) throw new OwnerParamError(`Unknown setting ${k}`);
      if (v === null) delete next[k];
      else if (typeof v !== "number" || !Number.isFinite(v) || v < 0) throw new OwnerParamError(`${k} must be a number ≥ 0`);
      else next[k] = v;
    }
    cur.settings = next;
  }
  all[ruleId] = cur;
  await OwnerSetting.updateOne({ key: "alerts:rules" }, { $set: { value: all, updatedBy: actor } }, { upsert: true });
  return { ruleId, ...cur };
}

// Settings → Alert rules: every rule with its defaults, the owner's overrides and the last run's line.
export async function ruleList() {
  const [doc, run] = await Promise.all([OwnerSetting.findOne({ key: "alerts:rules" }).lean(), lastRun()]);
  const overrides = doc?.value || {};
  const logOf = new Map((run?.rules || []).map((r) => [r.id, r]));
  const { RULES } = await import("@/lib/owner/alerts/registry");
  return {
    lastRunAt: run?.lastRunAt || null,
    rules: RULES.map((r) => {
      const o = overrides[r.id] || {};
      const l = logOf.get(r.id);
      return {
        id: r.id, department: r.department, title: r.title, description: r.description, defaultSeverity: r.defaultSeverity, defaults: r.settings,
        muted: !!o.muted, severity: SEVERITIES.includes(o.severity) ? o.severity : null, settings: { ...r.settings, ...(o.settings || {}) }, overridden: o.settings || {},
        lastRun: l ? { ok: l.ok, findings: l.findings ?? null, ms: l.ms ?? null, error: l.error || null } : null,
      };
    }),
  };
}
