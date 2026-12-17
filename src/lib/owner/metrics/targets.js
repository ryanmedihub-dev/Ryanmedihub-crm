// Monthly targets: what the owner set, what was done (from the existing metrics, same definitions),
// achievement, pace and a month-end projection. Writes: OwnerTarget only (Settings → Targets).
import * as XLSX from "xlsx";
import Employee from "@/models/Employee";
import OwnerTarget from "@/models/OwnerTarget";
import { COLLAB_BRANCHES, MAIN_BRANCHES } from "@/lib/branches";
import { toISTDateKey } from "@/lib/dates";
import { METRIC_LABELS, SCOPE_METRICS, TARGET_METRICS, TARGET_SCOPES, TARGET_BOOKS, monthWindow, progressOf } from "@/lib/owner/targetsMath";
import { DIRECT_CLINIC_EMPLOYEE_IDS, roleGroupOf } from "@/lib/owner/definitions";
import { OwnerParamError } from "@/lib/owner/params";
import { workStats } from "@/lib/owner/metrics/team";
import { tlKey } from "@/lib/owner/people";

export * from "@/lib/owner/targetsMath";

export function parseMonth({ year, month }, now = new Date()) {
  const [ty, tm] = toISTDateKey(now).split("-").map(Number);
  const y = year === undefined || year === "" ? ty : Number(year), m = month === undefined || month === "" ? tm : Number(month);
  if (!Number.isInteger(y) || y < 2024 || y > 2100 || !Number.isInteger(m) || m < 1 || m > 12) throw new OwnerParamError("Pick a real month");
  return { year: y, month: m };
}
export const parseBooks = (books, entity) => {
  const b = books || (entity === "SHARED" ? "ALL" : entity) || "ALL";
  if (!TARGET_BOOKS.includes(b)) throw new OwnerParamError("books must be ALL, RYAN or LADOLCE");
  return b;
};

// ── Who can have a target ──
export async function scopeItems() {
  const staff = await Employee.find({ isactive: true, mergedInto: null, _id: { $nin: DIRECT_CLINIC_EMPLOYEE_IDS } }).select("name role branch tlName").sort({ name: 1 }).lean();
  const person = (e) => ({ id: String(e._id), name: e.name, sub: [e.role, e.branch].filter(Boolean).join(" · "), branch: e.branch || "", tl: (e.tlName || "").trim() });
  const agents = staff.filter((e) => roleGroupOf(e.role) === "agents").map(person);
  const tls = [...new Set(staff.map((e) => (e.tlName || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  return {
    company: [{ id: "", name: "Whole company", sub: "" }],
    branch: [...MAIN_BRANCHES.map((b) => ({ id: b, name: b, sub: "Main branch" })), ...COLLAB_BRANCHES.map((b) => ({ id: b, name: b, sub: "Collab" }))],
    tl: tls.map((t) => ({ id: t, name: t, sub: `${plural(agents.filter((a) => a.tl === t).length, "agent")}` })),
    agent: agents,
    counsellor: staff.filter((e) => roleGroupOf(e.role) === "counsellors").map(person),
  };
}
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

// ── Actuals, from the existing metrics ──
const keyOf = (scope, scopeId, metric) => `${scope}|${scopeId}|${metric}`;
export async function actualsFor(targets, win, entity) {
  const out = new Map();
  if (win.state === "future" || !targets.length) return out;
  const { runMetric } = await import("@/lib/owner/registry"); // registry lists this file's metrics
  const ctx = { entity };
  const P = { from: win.from, to: win.to };
  const wants = (scope, metrics) => targets.some((t) => t.scope === scope && (!metrics || metrics.includes(t.metric)));
  const put = (scope, id, values) => { for (const m of TARGET_METRICS) if (values[m] !== undefined) out.set(keyOf(scope, id, m), values[m] || 0); };
  const FUNNEL = ["appointments", "consulted", "converted"], SALES = ["revenue", "cashCollected"];
  const jobs = [];

  if (wants("company")) jobs.push((async () => {
    const [s, f, sg, n] = await Promise.all([
      runMetric("sales.kpis", { ...P, branch: "All" }, ctx), runMetric("patients.funnel", { ...P, branch: "All" }, ctx),
      runMetric("surgery.kpis", { ...P, branch: "All" }, ctx), runMetric("patients.newAdded", { ...P, branch: "All" }, ctx),
    ]);
    put("company", "", { revenue: s.revenue, cashCollected: s.cashCollected, appointments: f.appointments, consulted: f.consulted, converted: f.converted, surgeries: sg.surgeries, newPatients: n.total });
  })());

  if (wants("branch")) jobs.push((async () => {
    const [sales, funnel] = await Promise.all([
      wants("branch", SALES) ? runMetric("sales.byGroup", { ...P, branch: "All", groupBy: "branch" }, ctx) : { rows: [] },
      wants("branch", FUNNEL) ? runMetric("patients.funnel", { ...P, branch: "All", groupBy: "branch" }, ctx) : { rows: [] },
    ]);
    for (const r of sales.rows) put("branch", r.key, { revenue: r.revenue, cashCollected: r.cashCollected });
    for (const r of funnel.rows) put("branch", r.key, { appointments: r.appointments, consulted: r.consulted, converted: r.converted });
    // Surgeries and new patients have no per-branch grouping: one call per branch that has such a target.
    const each = [...new Set(targets.filter((t) => t.scope === "branch" && ["surgeries", "newPatients"].includes(t.metric)).map((t) => t.scopeId))];
    await Promise.all(each.map(async (b) => {
      const [sg, n] = await Promise.all([runMetric("surgery.kpis", { ...P, branch: b }, ctx), runMetric("patients.newAdded", { ...P, branch: b }, ctx)]);
      put("branch", b, { surgeries: sg.surgeries, newPatients: n.total });
    }));
  })());

  // Agents and TLs (a TL's figures = the sum of their agents', those who left included, as on Sales → Teams).
  if (wants("agent") || wants("tl")) jobs.push((async () => {
    const [board, funnel, added, led] = await Promise.all([
      runMetric("sales.agentLeaderboard", { ...P, branch: "All", role: "agent" }, ctx),
      runMetric("patients.funnel", { ...P, branch: "All", groupBy: "agent" }, ctx),
      wants("agent", ["newPatients"]) || wants("tl", ["newPatients"]) ? workStats(P, ctx) : new Map(),
      wants("tl") ? Employee.find({ mergedInto: null, _id: { $nin: DIRECT_CLINIC_EMPLOYEE_IDS }, tlName: { $nin: ["", null] } }).select("role tlName").lean() : [],
    ]);
    const per = new Map();
    const add = (id, values) => per.set(id, { ...per.get(id), ...values });
    for (const r of board.rows) add(r.employeeId, { revenue: r.revenue, cashCollected: r.cashCollected });
    for (const r of funnel.rows) if (!r.bucket) add(r.key, { appointments: r.appointments, consulted: r.consulted, converted: r.converted });
    for (const [id, s] of added) add(id, { newPatients: s.patientsAdded || 0 });
    for (const [id, v] of per) put("agent", id, v);
    for (const id of new Set(targets.filter((t) => t.scope === "tl").map((t) => t.scopeId))) {
      const members = led.filter((e) => tlKey(e.tlName) === tlKey(id) && ["agents", "management"].includes(roleGroupOf(e.role)));
      put("tl", id, Object.fromEntries(SCOPE_METRICS.tl.map((m) => [m, members.reduce((t, e) => t + (per.get(String(e._id))?.[m] || 0), 0)])));
    }
  })());

  if (wants("counsellor")) jobs.push((async () => {
    const [board, funnel] = await Promise.all([
      runMetric("sales.agentLeaderboard", { ...P, branch: "All", role: "counsellor" }, ctx),
      runMetric("patients.funnel", { ...P, branch: "All", groupBy: "counsellor" }, ctx),
    ]);
    for (const r of board.rows) put("counsellor", r.employeeId, { revenue: r.revenue, cashCollected: r.cashCollected });
    for (const r of funnel.rows) if (!r.bucket) put("counsellor", r.key, { appointments: r.appointments, consulted: r.consulted, converted: r.converted });
  })());

  await Promise.all(jobs);
  return out;
}

// ── Read ──
const view = (t) => ({ scope: t.scope, scopeId: t.scopeId, metric: t.metric, value: t.value });
export async function targetRows({ year, month, books }) {
  return (await OwnerTarget.find({ year, month, books }).select("scope scopeId metric value").lean()).map(view);
}

// Targets of a month with actual, achievement, pace, projection and status; scope / scopeId narrow it.
export async function targetsWithProgress({ year, month, books, scope, scopeId, now = new Date() }) {
  const win = monthWindow(year, month, now);
  let targets = await targetRows({ year, month, books });
  if (scope) targets = targets.filter((t) => t.scope === scope && (scopeId === undefined || t.scopeId === scopeId));
  const window = { from: win.from, to: win.to, state: win.state, days: win.days, elapsed: win.elapsed, pace: win.pace };
  if (!targets.length) return { year, month, books, window, rows: [] };
  const [actuals, items] = await Promise.all([actualsFor(targets, win, books), scopeItems()]);
  const nameOf = new Map(TARGET_SCOPES.flatMap((s) => items[s].map((i) => [`${s}|${i.id}`, i.name])));
  const rows = targets.map((t) => ({
    ...t, name: nameOf.get(`${t.scope}|${t.scopeId}`) || t.scopeId || "Company", metricLabel: METRIC_LABELS[t.metric],
    ...progressOf(t.value, actuals.get(keyOf(t.scope, t.scopeId, t.metric)) || 0, win),
  }));
  return { year, month, books, window, rows };
}

// ── Write ──
// rows: [{ scope, scopeId, metric, value }]; value null / "" removes the target.
export async function saveTargets({ year, month, books, rows }, actor) {
  if (!Array.isArray(rows) || rows.length > 5000) throw new OwnerParamError("rows must be a list of at most 5000 targets");
  const ops = rows.map((r, i) => {
    const at = `Row ${i + 1}`;
    if (!TARGET_SCOPES.includes(r?.scope)) throw new OwnerParamError(`${at}: unknown scope`);
    if (!SCOPE_METRICS[r.scope].includes(r.metric)) throw new OwnerParamError(`${at}: ${r.scope} can't have a ${r.metric} target`);
    const scopeId = r.scope === "company" ? "" : String(r.scopeId ?? "").trim();
    if ((r.scope !== "company" && !scopeId) || scopeId.length > 80) throw new OwnerParamError(`${at}: missing who the target is for`);
    const filter = { scope: r.scope, scopeId, metric: r.metric, year, month, books };
    if (r.value === null || r.value === "" || r.value === undefined) return { deleteOne: { filter } };
    const value = Number(r.value);
    if (!Number.isFinite(value) || value < 0 || value > 1e11) throw new OwnerParamError(`${at}: target must be a number ≥ 0`);
    return { updateOne: { filter, update: { $set: { value, updatedBy: actor }, $setOnInsert: { createdBy: actor } }, upsert: true } };
  });
  if (ops.length) await OwnerTarget.bulkWrite(ops, { ordered: false });
  return { saved: ops.filter((o) => o.updateOne).length, removed: ops.filter((o) => o.deleteOne).length };
}

// ── Excel: one sheet, a row per person / branch, a column per metric ──
const COLS = ["Scope", "ID", "Name", ...TARGET_METRICS.map((m) => METRIC_LABELS[m])];
const SCOPE_BY_LABEL = { company: "company", branch: "branch", tl: "tl", agent: "agent", counsellor: "counsellor" };

export async function templateFile({ year, month, books }) {
  const [items, targets] = await Promise.all([scopeItems(), targetRows({ year, month, books })]);
  const have = new Map(targets.map((t) => [keyOf(t.scope, t.scopeId, t.metric), t.value]));
  const rows = TARGET_SCOPES.flatMap((s) => items[s].map((i) => [s, i.id, i.name, ...TARGET_METRICS.map((m) => (SCOPE_METRICS[s].includes(m) ? have.get(keyOf(s, i.id, m)) ?? "" : "—"))]));
  const ws = XLSX.utils.aoa_to_sheet([COLS, ...rows]);
  ws["!cols"] = [{ wch: 11 }, { wch: 26 }, { wch: 28 }, ...TARGET_METRICS.map(() => ({ wch: 15 }))];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, `Targets ${year}-${String(month).padStart(2, "0")}`);
  const help = XLSX.utils.aoa_to_sheet([["How to fill"], ["Type a number under a metric to set that target; leave it blank for no target."], ["Don't change Scope or ID. \"—\" means the target doesn't apply."], [`Books: ${books}`]]);
  XLSX.utils.book_append_sheet(wb, help, "Help");
  return { buffer: XLSX.write(wb, { type: "buffer", bookType: "xlsx" }), contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", fileName: `targets-${year}-${String(month).padStart(2, "0")}-${books}.xlsx` };
}

// The uploaded sheet → rows to put in the grid (not saved; the owner checks and saves). Pure but for scopeItems.
export function parseTargetSheet(buffer, items) {
  const wb = XLSX.read(buffer, { type: "buffer" });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const aoa = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "", raw: true });
  const head = (aoa[0] || []).map((h) => String(h).trim());
  const colOf = Object.fromEntries(TARGET_METRICS.map((m) => [m, head.indexOf(METRIC_LABELS[m])]));
  if (head[0] !== "Scope" || head[1] !== "ID" || Object.values(colOf).every((c) => c < 0)) throw new OwnerParamError("This isn't the targets template: download it from Settings → Targets.");
  const known = new Set(TARGET_SCOPES.flatMap((s) => items[s].map((i) => `${s}|${i.id}`)));
  const rows = [], errors = [];
  aoa.slice(1).forEach((line, i) => {
    const scope = SCOPE_BY_LABEL[String(line[0]).trim().toLowerCase()];
    const scopeId = String(line[1] ?? "").trim();
    if (!scope && !scopeId) return;
    if (!scope || !known.has(`${scope}|${scopeId}`)) { errors.push(`Row ${i + 2}: unknown ${scope || "scope"} "${scopeId || line[2]}"`); return; }
    for (const m of SCOPE_METRICS[scope]) {
      const raw = colOf[m] >= 0 ? line[colOf[m]] : "";
      if (raw === "" || raw === "—") continue;
      const value = typeof raw === "number" ? raw : Number(String(raw).replace(/[₹,\s]/g, ""));
      if (!Number.isFinite(value) || value < 0) errors.push(`Row ${i + 2}: ${METRIC_LABELS[m]} "${raw}" isn't a number`);
      else rows.push({ scope, scopeId, metric: m, value });
    }
  });
  return { rows, errors: errors.slice(0, 50), errorCount: errors.length };
}

// ── Metrics (assistant) ──
const MONTH_PROPS = {
  year: { type: "integer", minimum: 2024, maximum: 2100, description: "Default: this month's year (IST)" },
  month: { type: "integer", minimum: 1, maximum: 12, description: "Default: this month (IST)" },
  books: { type: "string", enum: TARGET_BOOKS, description: "Targets of which books. Default: the active books" },
};
const schema = (properties, required = []) => ({ type: "object", properties, required, additionalProperties: false });

export const TARGET_METRICS_LIST = [
  {
    id: "targets.list", department: "sales", title: "Targets and achievement",
    description: "The monthly targets the owner set (company, branches, team leaders, agents, counsellors) with the actual figure (same definitions as the rest of the panel), achievement %, pace % (share of the month gone, IST), projected month-end and status (ahead / on track / behind; behind = achievement more than 20 points under pace). This month = month to date. No row = no target set.",
    params: schema({ ...MONTH_PROPS, scope: { type: "string", enum: TARGET_SCOPES } }), ai: true, maxRows: 2000,
    run: async (p, ctx) => targetsWithProgress({ ...parseMonth(p), books: parseBooks(p.books, ctx.entity), scope: p.scope }),
  },
  {
    id: "targets.progress", department: "sales", title: "One target's progress",
    description: "Target vs actual for one branch, team leader (scopeId = TL name), agent or counsellor (scopeId = employee id), or the company (scopeId \"\"): per metric target, actual, achievement %, pace %, status and projected month-end.",
    params: schema({ ...MONTH_PROPS, scope: { type: "string", enum: TARGET_SCOPES }, scopeId: { type: "string" } }, ["scope"]), ai: true,
    run: async (p, ctx) => targetsWithProgress({ ...parseMonth(p), books: parseBooks(p.books, ctx.entity), scope: p.scope, scopeId: p.scope === "company" ? "" : String(p.scopeId || "") }),
  },
];
