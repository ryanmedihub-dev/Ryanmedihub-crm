// Inventory department pages (v2 part 11): overview, one stock item, expiry buckets.
// Stock isn't split by branch or books (location is free text); medicine sales follow the books.
import mongoose from "mongoose";
import Stock from "@/models/Stock";
import Transactions from "@/models/Transactions";
import Vendor from "@/models/Vendor";
import { stockState, stockValue } from "@/lib/owner/definitions";
import { INVENTORY_METRICS, items, medicineSales } from "@/lib/owner/metrics/inventory";
import { revenueTxnMatch, withBooks } from "@/lib/owner/matches";
import { BRANCH_PROP, LIST_PROPS, OwnerParamError, PERIOD_PROPS } from "@/lib/owner/params";
import { addDays } from "@/lib/owner/periods";
import { todayISTKey } from "@/lib/dates";

const money = (n) => Math.round((n || 0) * 100) / 100;
const schema = (properties, required = []) => ({ type: "object", properties, required, additionalProperties: false });
const kpis = (p, ctx) => INVENTORY_METRICS.find((m) => m.id === "inventory.kpis").run(p, ctx);

// Expiry buckets by days left (stockState's daysToExpiry). Value at purchase cost of what is left.
export const EXPIRY_BUCKETS = [["expired", "Expired", (d) => d < 0], ["30", "In 30 days", (d) => d >= 0 && d < 30], ["60", "In 31–60 days", (d) => d >= 30 && d < 60], ["90", "In 61–90 days", (d) => d >= 60 && d < 90]];
export function expiryBuckets(list) {
  return EXPIRY_BUCKETS.map(([key, label, inIt]) => {
    const mine = list.filter((s) => s.daysToExpiry !== null && inIt(s.daysToExpiry));
    const v = stockValue(mine);
    return { key, label, count: mine.length, value: v.cost, noCost: v.noCost, units: money(mine.reduce((t, s) => t + Math.max(0, s.totalQuantity || 0), 0)) };
  });
}

async function overview({ from, to, branch, location }, ctx) {
  const [k, all, top] = await Promise.all([kpis({ location }, ctx), items(location), medicineSales({ from, to, branch, groupBy: "medicine" }, ctx)]);
  return { ...k, expiry: expiryBuckets(all), topMedicines: top.rows.slice(0, 8), sales: top.total };
}

async function expiry({ bucket = "30", location, q, page = 1, pageSize = 25 }) {
  const all = await items(location);
  const [, , inIt] = EXPIRY_BUCKETS.find(([k]) => k === bucket) || EXPIRY_BUCKETS[1];
  const text = String(q || "").trim().toLowerCase();
  const rows = all.filter((s) => s.daysToExpiry !== null && inIt(s.daysToExpiry) && (!text || s.name.toLowerCase().includes(text))).sort((a, b) => a.daysToExpiry - b.daysToExpiry);
  return {
    buckets: expiryBuckets(all), total: rows.length,
    rows: rows.slice((page - 1) * pageSize, page * pageSize).map((s) => ({ id: String(s._id), name: s.name, location: s.location || "", qty: s.totalQuantity || 0, unit: s.unit || "", expiry: s.expiry, daysToExpiry: s.daysToExpiry, cost: s.purchaseAmt ?? null, value: s.purchaseAmt > 0 ? money(Math.max(0, s.totalQuantity || 0) * s.purchaseAmt) : null, mrp: s.mrp ?? null })),
  };
}

async function stockDetail({ id }, ctx) {
  if (!mongoose.isValidObjectId(id)) throw new OwnerParamError("No stock item with this id", 404);
  const full = await Stock.findById(id).lean();
  if (!full) throw new OwnerParamError("No stock item with this id", 404);
  const item = { ...full, ...stockState(full) };
  const today = todayISTKey();
  const since = `${addDays(`${today.slice(0, 7)}-01`, -340).slice(0, 7)}-01`; // 12 months up to this one
  const match = withBooks(ctx.entity, { ...revenueTxnMatch(), medicineId: item._id, date: { $gte: new Date(`${since}T00:00:00+05:30`) } }, "branch", "Transactions");
  const [vendors, monthly, recent, ever] = await Promise.all([
    item.vendors?.length ? Vendor.find({ _id: { $in: item.vendors } }).select("name contact").lean() : [],
    Transactions.aggregate([{ $match: match }, { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$date", timezone: "Asia/Kolkata" } }, revenue: { $sum: "$amount" }, units: { $sum: { $ifNull: ["$quantity", 0] } }, sales: { $sum: 1 } } }]),
    Transactions.find(withBooks(ctx.entity, { ...revenueTxnMatch(), medicineId: item._id }, "branch", "Transactions")).select("date quantity perUnitCost amount patient patientName branch method").populate("patient", "personal.name").sort({ date: -1 }).limit(100).lean(),
    Transactions.aggregate([{ $match: withBooks(ctx.entity, { ...revenueTxnMatch(), medicineId: item._id }, "branch", "Transactions") }, { $group: { _id: null, revenue: { $sum: "$amount" }, units: { $sum: { $ifNull: ["$quantity", 0] } }, sales: { $sum: 1 }, first: { $min: "$date" }, last: { $max: "$date" } } }]),
  ]);
  const by = new Map(monthly.map((m) => [m._id, m]));
  const months = Array.from({ length: 12 }, (_, i) => { const d = new Date(`${since}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + i); return d.toISOString().slice(0, 7); });
  const e = ever[0];
  return {
    id, name: item.name, location: item.location || "", qty: item.totalQuantity || 0, unit: item.unit || "", mrp: item.mrp ?? null, cost: item.purchaseAmt ?? null, soldAt: full?.soldAmt ?? null,
    value: item.purchaseAmt > 0 ? money(Math.max(0, item.totalQuantity || 0) * item.purchaseAmt) : null, valueMrp: money(Math.max(0, item.totalQuantity || 0) * (item.mrp || 0)),
    expiry: item.expiry || null, daysToExpiry: item.daysToExpiry, state: item.expired ? "expired" : item.out ? "out" : item.low ? "low" : item.expiring30 ? "expiring30" : "",
    gstNo: full?.gstNo || "", weight: full?.weight ?? null, createdBy: full?.createdBy?.name || "", createdAt: full?.createdBy?.date || null, updatedAt: item.updatedAt || null,
    vendors: vendors.map((v) => ({ id: String(v._id), name: v.name, contact: v.contact || "" })),
    sold: { revenue: money(e?.revenue), units: e?.units || 0, sales: e?.sales || 0, first: e?.first || null, last: e?.last || null },
    monthly: months.map((m) => ({ bucket: m, revenue: money(by.get(m)?.revenue), units: by.get(m)?.units || 0 })),
    sales: recent.map((t) => ({ id: String(t._id), date: t.date, patientId: t.patient?._id ? String(t.patient._id) : null, patient: t.patient?.personal?.name || t.patientName || "Walk-in", qty: t.quantity ?? null, price: t.perUnitCost ?? null, amount: money(t.amount), branch: t.branch || "", method: t.method || "" })),
    history: (full?.editors || []).map((x) => ({ date: x.date, by: x.name || "", changes: (x.updatedFields || []).map((f) => ({ field: f.name, from: f.previousValue ?? "", to: f.newValue ?? "" })) })).reverse(),
  };
}

const LOCATION = { location: { type: "string", description: "Stock location exactly as recorded (free text)" } };
export const INVENTORY_DEPT_METRICS = [
  {
    id: "inventory.overview", department: "inventory", title: "Inventory overview",
    description: "Stock now (inventory.kpis), expiry buckets with value at cost, and the top 8 medicines sold in the period with total medicine sales.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP, ...LOCATION }, ["from", "to"]), ai: false,
    run: overview,
  },
  {
    id: "inventory.expiry", department: "inventory", title: "Stock by expiry",
    description: "Stock items by expiry: expired, in 30 days, 31–60, 61–90 (count, units, value at purchase cost; items with no cost counted in noCost), and the items of one bucket, soonest first.",
    params: schema({ bucket: { type: "string", enum: EXPIRY_BUCKETS.map(([k]) => k) }, ...LOCATION, q: { type: "string" }, ...LIST_PROPS }), ai: true, maxRows: 50,
    run: expiry,
  },
  {
    id: "inventory.stockDetail", department: "inventory", title: "One stock item",
    description: "One stock item: quantity, unit, MRP, purchase cost, value, location, expiry, vendors, GST no.; medicine sold from it (all time, and per month for the last 12 months), the last 100 sales and its change history (edits recorded on the item: no separate audits or transfers are kept).",
    params: schema({ id: { type: "string" } }, ["id"]), ai: true,
    run: stockDetail,
  },
];
