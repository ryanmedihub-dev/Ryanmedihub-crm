// Runs the alert rules and stores their findings (see findings.js reconcile for the state rules).
// Alert routes read OwnerAlert directly (no Redis cache), so a run or a resolve shows at once.
import OwnerAlert from "@/models/OwnerAlert";
import OwnerAlertAck from "@/models/OwnerAlertAck";
import OwnerSetting from "@/models/OwnerSetting";
import { ackContext, dropAcked, effectiveRule, reconcile, staleAcks } from "@/lib/owner/alerts/findings";
import { RULES } from "@/lib/owner/alerts/registry";

export const RULE_TIMEOUT_MS = 20_000;
export const STALE_MS = 15 * 60_000; // a page view re-runs the rules when the last run is older
const LOCK_MS = 120_000;

export const ruleOverrides = async () => (await OwnerSetting.findOne({ key: "alerts:rules" }).lean())?.value || {};
export const lastRun = async () => (await OwnerSetting.findOne({ key: "alerts:run" }).lean())?.value || null;
export const baselineInfo = async () => (await OwnerSetting.findOne({ key: "alerts:baseline" }).lean())?.value || null;

// One rule run inside its ack scope → { found (acked items dropped), seen (every item key that matched) }.
async function runRule(rule, acked, now) {
  const store = { acked, seen: new Set() };
  const found = await ackContext.run(store, () => withTimeout(rule.run(rule.settings, { entity: "ALL", now }), RULE_TIMEOUT_MS, rule.id));
  for (const f of found) for (const k of f.itemKeys || []) store.seen.add(k);
  return { found: dropAcked(found, acked), seen: store.seen };
}

// One run at a time across instances: a lock document that frees itself after LOCK_MS.
// ponytail: Mongo lock, not Redis SET NX; one extra round trip per run, same guarantee.
async function takeLock(now) {
  try {
    const r = await OwnerSetting.findOneAndUpdate(
      { key: "alerts:lock", $or: [{ until: null }, { until: { $lt: now } }] },
      { $set: { until: new Date(now.getTime() + LOCK_MS) } },
      { upsert: true, returnDocument: "after" },
    );
    return !!r;
  } catch (e) {
    if (e?.code === 11000) return false; // someone else holds it (the upsert lost the race)
    throw e;
  }
}
const freeLock = () => OwnerSetting.updateOne({ key: "alerts:lock" }, { $set: { until: null } });

const withTimeout = (p, ms, id) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(`${id} took over ${ms / 1000}s`)), ms))]);

/*
 * Runs every rule (or ruleIds) for all books and stores the findings, tagged with their books.
 * → { ran, skipped?: "locked", rules: [{ id, ok, ms, findings, error? }], ms }
 */
export async function runAlerts({ ruleIds, now = new Date(), deps = {} } = {}) {
  const rules = deps.rules || RULES;
  if (!(await takeLock(now))) return { ran: false, skipped: "locked" };
  const started = Date.now();
  try {
    const overrides = await ruleOverrides();
    const picked = rules.filter((r) => !ruleIds || ruleIds.includes(r.id)).map((r) => effectiveRule(r, overrides[r.id]));
    const chosen = picked.filter((r) => !r.muted);
    const muted = picked.filter((r) => r.muted).map((r) => r.id); // their open alerts resolve, as if nothing was found
    const ackedBy = new Map();
    for (const a of await OwnerAlertAck.find({ ruleId: { $in: chosen.map((r) => r.id) } }).select("ruleId itemKey").lean()) {
      if (!ackedBy.has(a.ruleId)) ackedBy.set(a.ruleId, new Set());
      ackedBy.get(a.ruleId).add(a.itemKey);
    }
    const results = await Promise.allSettled(chosen.map(async (rule) => {
      const t = Date.now();
      const acked = ackedBy.get(rule.id) || new Set();
      const { found, seen } = await runRule(rule, acked, now);
      return { found: rule.severityOverride ? found.map((f) => ({ ...f, severity: rule.severityOverride })) : found, ms: Date.now() - t, stale: staleAcks(acked, seen) };
    }));
    const log = chosen.map((r, i) => {
      const x = results[i];
      if (x.status === "rejected") console.error(`[owner-alerts] ${r.id}`, x.reason);
      return x.status === "fulfilled" ? { id: r.id, ok: true, ms: x.value.ms, findings: x.value.found.length } : { id: r.id, ok: false, error: String(x.reason?.message || x.reason).slice(0, 300) };
    });
    const findings = results.flatMap((x) => (x.status === "fulfilled" ? x.value.found : []));
    const okRules = [...log.filter((l) => l.ok).map((l) => l.id), ...muted];
    const existing = await OwnerAlert.find({ $or: [{ ruleId: { $in: okRules } }, { key: { $in: findings.map((f) => f.key) } }] }).lean();
    const { inserts, updates } = reconcile(existing, findings, okRules, now);
    const ops = [
      ...inserts.map((doc) => ({ updateOne: { filter: { key: doc.key }, update: { $setOnInsert: doc }, upsert: true } })),
      ...updates.map(({ id, set }) => ({ updateOne: { filter: { _id: id }, update: { $set: set } } })),
    ];
    if (ops.length) await OwnerAlert.bulkWrite(ops, { ordered: false });
    // Acked items that stopped matching: forget them, so the same problem coming back alerts again.
    const stale = chosen.flatMap((r, i) => (results[i].status === "fulfilled" ? results[i].value.stale.map((itemKey) => ({ ruleId: r.id, itemKey })) : []));
    if (stale.length) await OwnerAlertAck.bulkWrite(stale.map((filter) => ({ deleteOne: { filter } })), { ordered: false });
    const ms = Date.now() - started;
    if (!ruleIds) await OwnerSetting.updateOne({ key: "alerts:run" }, { $set: { value: { lastRunAt: now, ms, rules: log } } }, { upsert: true });
    else {
      // One rule re-run (its settings changed): update its line of the last full run's log.
      const prev = await lastRun();
      if (prev) await OwnerSetting.updateOne({ key: "alerts:run" }, { $set: { "value.rules": [...(prev.rules || []).filter((r) => !ruleIds.includes(r.id)), ...log] } });
    }
    return { ran: true, rules: log, ms, inserts: inserts.length, updates: updates.length, acksCleared: stale.length };
  } finally {
    await freeLock();
  }
}

/*
 * "Start fresh": every rule (muted ones too) runs with no acks; every item that matches now is acked
 * (reason "baseline"); then a normal run, and whatever is still open or snoozed is resolved, so the bell
 * reads 0. From then on only new items alert. apply false → counts only, nothing written.
 */
export async function baselineAlerts(by, { apply = false, now = new Date(), deps = {} } = {}) {
  const overrides = await ruleOverrides();
  const all = (deps.rules || RULES).map((r) => effectiveRule(r, overrides[r.id]));
  const results = await Promise.allSettled(all.map((r) => runRule(r, new Set(), now)));
  const perRule = all.map((r, i) => (results[i].status === "fulfilled"
    ? { id: r.id, ok: true, items: results[i].value.seen.size, findings: results[i].value.found.length }
    : { id: r.id, ok: false, error: String(results[i].reason?.message || results[i].reason).slice(0, 300) }));
  const openBefore = await OwnerAlert.countDocuments({ status: { $in: ["open", "snoozed"] } });
  const report = { apply, at: now, rules: perRule, items: perRule.reduce((t, r) => t + (r.items || 0), 0), openBefore };
  if (!apply) return report;

  const ops = all.flatMap((r, i) => (results[i].status === "fulfilled" ? [...results[i].value.seen] : []).map((itemKey) => ({
    updateOne: { filter: { ruleId: r.id, itemKey }, update: { $setOnInsert: { ruleId: r.id, itemKey, ackedAt: now, reason: "baseline", by } }, upsert: true },
  })));
  for (let i = 0; i < ops.length; i += 1000) await OwnerAlertAck.bulkWrite(ops.slice(i, i + 1000), { ordered: false });
  const run = await runAlerts({ now });
  const closed = await OwnerAlert.updateMany({ status: { $in: ["open", "snoozed"] } }, { $set: { status: "resolved", autoResolved: false, resolvedAt: now, resolvedBy: by, snoozedUntil: null, note: "Start fresh: marked as seen" } });
  await OwnerSetting.updateOne({ key: "alerts:baseline" }, { $set: { value: { at: now, by, acks: ops.length }, updatedBy: by } }, { upsert: true });
  return { ...report, acksWritten: ops.length, run: run.ran ? { ms: run.ms, inserts: run.inserts } : run, resolved: closed.modifiedCount, openAfter: await OwnerAlert.countDocuments({ status: "open" }) };
}
