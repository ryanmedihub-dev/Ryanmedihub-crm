// Stock (not split by branch or books: location is free text) and medicine sales (revenue, follows the books).
import mongoose from "mongoose";
import Stock from "@/models/Stock";
import Transactions from "@/models/Transactions";
import Vendor from "@/models/Vendor";
import { istDayBucket } from "@/lib/dates";
import { LOW_STOCK_UNITS, stockState, stockValue } from "@/lib/owner/definitions";
import { formatBucket } from "@/lib/owner/format";
import { revenueTxnMatch, txnMatch, withBooks } from "@/lib/owner/matches";
import { BRANCH_PROP, LIST_PROPS, OwnerParamError, PERIOD_PROPS } from "@/lib/owner/params";
import { bucketsOf, dateMatch } from "@/lib/owner/periods";

const money = (n) => Math.round((n || 0) * 100) / 100;
const STATUSES = ["all", "low", "out", "expired", "expiring30", "expiring90"];

// ponytail: all items are loaded per request (~550 today, cached 2 min). Page in Mongo past ~20k items.
export async function items(location) {
  const all = await Stock.find(location ? { location } : {}).select("name location totalQuantity unit mrp purchaseAmt expiry vendors updatedAt").lean();
  const now = new Date();
  return all.map((s) => ({ ...s, ...stockState(s, now) }));
}

export async function stockRows({ location, status = "all", q, sort = "name", dir }) {
  const text = String(q || "").trim().toLowerCase();
  const rows = (await items(location)).filter((s) => (status === "all" || s[status]) && (!text || s.name.toLowerCase().includes(text)));
  const key = { name: (s) => s.name.toLowerCase(), qty: (s) => s.totalQuantity || 0, value: (s) => (s.totalQuantity || 0) * (s.purchaseAmt || 0), expiry: (s) => (s.expiry ? new Date(s.expiry).getTime() : Infinity) }[sort] || ((s) => s.name.toLowerCase());
  const way = (dir || (sort === "name" || sort === "expiry" ? "asc" : "desc")) === "asc" ? 1 : -1;
  rows.sort((a, b) => (key(a) > key(b) ? way : key(a) < key(b) ? -way : 0));
  const vendorIds = [...new Set(rows.flatMap((s) => (s.vendors || []).map(String)))];
  const vendors = new Map((vendorIds.length ? await Vendor.find({ _id: { $in: vendorIds } }).select("name").lean() : []).map((v) => [String(v._id), v.name]));
  return rows.map((s) => ({
    id: String(s._id), name: s.name, location: s.location || "", qty: s.totalQuantity || 0, unit: s.unit || "", mrp: s.mrp ?? null, cost: s.purchaseAmt ?? null,
    value: s.purchaseAmt > 0 ? money(Math.max(0, s.totalQuantity || 0) * s.purchaseAmt) : null, expiry: s.expiry || null, daysToExpiry: s.daysToExpiry,
    state: s.expired ? "expired" : s.out ? "out" : s.low ? "low" : s.expiring30 ? "expiring30" : "",
    vendors: (s.vendors || []).map((v) => vendors.get(String(v))).filter(Boolean).join(", "), updatedAt: s.updatedAt || null,
  }));
}

export const salesBase = (p, entity) => ({ ...txnMatch(revenueTxnMatch(), p, entity), transactionCategory: "MEDICINE" });
export async function medicineSales({ groupBy = "medicine", ...p }, ctx) {
  const _id = { medicine: "$medicineId", day: istDayBucket("$date"), branch: "$branch" }[groupBy];
  const found = await Transactions.aggregate([
    { $match: salesBase(p, ctx.entity) },
    { $group: { _id, revenue: { $sum: "$amount" }, units: { $sum: { $ifNull: ["$quantity", 0] } }, sales: { $sum: 1 } } },
  ]);
  const total = found.reduce((t, r) => ({ revenue: t.revenue + r.revenue, units: t.units + r.units, sales: t.sales + r.sales }), { revenue: 0, units: 0, sales: 0 });
  let rows;
  if (groupBy === "day") {
    const by = new Map(found.map((r) => [r._id, r]));
    rows = bucketsOf(p, "day").map((d) => ({ key: d, label: formatBucket(d, "day"), ...by.get(d), _id: undefined }));
  } else if (groupBy === "medicine") {
    const names = new Map((await Stock.find({ _id: { $in: found.map((r) => r._id).filter(Boolean) } }).select("name location").lean()).map((s) => [String(s._id), s]));
    rows = found.map((r) => {
      const s = r._id && names.get(String(r._id));
      return { key: r._id ? String(r._id) : "none", label: s ? s.name : r._id ? "Deleted item" : "Not linked to stock", location: s?.location || "", ...r, _id: undefined };
    });
  } else rows = found.map((r) => ({ key: r._id || "none", label: r._id || "No branch", ...r, _id: undefined }));
  rows = rows.map((r) => ({ ...r, revenue: money(r.revenue), units: r.units || 0, sales: r.sales || 0, avgPrice: r.units ? money(r.revenue / r.units) : null }));
  if (groupBy !== "day") rows.sort((a, b) => b.revenue - a.revenue || a.label.localeCompare(b.label));
  return { rows, total: { ...total, revenue: money(total.revenue) } };
}

const schema = (properties, required = []) => ({ type: "object", properties, required, additionalProperties: false });
const LOCATION = { location: { type: "string", description: "Stock location exactly as recorded (free text)" } };

export const INVENTORY_METRICS = [
  {
    id: "inventory.kpis",
    department: "inventory",
    title: "Stock summary",
    description: `Stock right now (not split by branch or books; location is free text): items, units, value at purchase cost (items with no cost recorded counted in noCost), value at MRP, low stock (1–${LOW_STOCK_UNITS} units), out of stock, expired, expiring within 30 days. Also the list of locations.`,
    params: schema({ ...LOCATION }),
    ai: true,
    run: async ({ location }) => {
      const all = await items(location);
      const count = (k) => all.filter((s) => s[k]).length;
      const locations = location ? [] : [...new Set((await Stock.distinct("location")).filter(Boolean).map((l) => l.trim()))].sort();
      return {
        items: all.length, units: money(all.reduce((t, s) => t + Math.max(0, s.totalQuantity || 0), 0)), value: stockValue(all),
        low: count("low"), out: count("out"), expired: count("expired"), expiring30: count("expiring30"), locations,
      };
    },
  },
  {
    id: "inventory.list",
    department: "inventory",
    title: "Stock items",
    description: `Stock items: name, location, quantity, unit, MRP, purchase cost, value, expiry, days to expiry, vendors, last updated. status: low (1–${LOW_STOCK_UNITS} units), out, expired, expiring30, expiring90.`,
    params: schema({ ...LOCATION, status: { type: "string", enum: STATUSES }, q: { type: "string" }, sort: { type: "string", enum: ["name", "qty", "value", "expiry"] }, ...LIST_PROPS }),
    ai: true,
    maxRows: 50,
    run: async ({ page = 1, pageSize = 25, ...p }) => {
      const rows = await stockRows(p);
      return { rows: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length };
    },
  },
  {
    id: "inventory.medicineSales",
    department: "inventory",
    title: "Medicine sales",
    description: "Medicine sold in the period (revenue entries of category Medicine): units, revenue, average price, by medicine, day or branch.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP, groupBy: { type: "string", enum: ["medicine", "day", "branch"] }, limit: { type: "integer", minimum: 1, maximum: 400 } }, ["from", "to"]),
    ai: true,
    maxRows: 400,
    run: async ({ limit, ...p }, ctx) => {
      const r = await medicineSales(p, ctx);
      return limit ? { ...r, rows: r.rows.slice(0, limit) } : r;
    },
  },
  {
    id: "inventory.movement",
    department: "inventory",
    title: "One stock item's history",
    description: "One item's medicine sales in the period and its change history (purchases, transfers, edits) as recorded on the item.",
    params: schema({ stockId: { type: "string" }, ...PERIOD_PROPS }, ["stockId", "from", "to"]),
    ai: false,
    run: async ({ stockId, from, to }, ctx) => {
      if (!mongoose.isValidObjectId(stockId)) throw new OwnerParamError("No stock item with this id", 404);
      const item = await Stock.findById(stockId).select("name location totalQuantity unit mrp purchaseAmt expiry editors createdBy").lean();
      if (!item) throw new OwnerParamError("No stock item with this id", 404);
      const sales = await Transactions.find(withBooks(ctx.entity, { ...revenueTxnMatch(), medicineId: item._id, date: dateMatch({ from, to }) }, "branch", "Transactions"))
        .select("date quantity perUnitCost amount patient patientName branch method").populate("patient", "personal.name").sort({ date: -1 }).limit(500).lean();
      const range = dateMatch({ from, to });
      return {
        item: { id: String(item._id), name: item.name, location: item.location || "", qty: item.totalQuantity || 0, unit: item.unit || "", mrp: item.mrp ?? null, cost: item.purchaseAmt ?? null, expiry: item.expiry || null, createdBy: item.createdBy?.name || "", createdAt: item.createdBy?.date || null },
        sales: sales.map((t) => ({ id: String(t._id), date: t.date, patientId: t.patient?._id ? String(t.patient._id) : null, patient: t.patient?.personal?.name || t.patientName || "Walk-in", qty: t.quantity ?? null, price: t.perUnitCost ?? null, amount: money(t.amount), branch: t.branch || "", method: t.method || "" })),
        history: (item.editors || [])
          .filter((e) => e.date && new Date(e.date) >= range.$gte && new Date(e.date) < range.$lt)
          .map((e) => ({ date: e.date, by: e.name || "", changes: (e.updatedFields || []).map((f) => ({ field: f.name, from: f.previousValue ?? "", to: f.newValue ?? "" })) }))
          .reverse(),
      };
    },
  },
];
