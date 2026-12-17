// Employees as the owner sees them: a merged duplicate counts as the employee who was kept.
import Employee from "@/models/Employee";
import { DIRECT_CLINIC_EMPLOYEE_IDS, DIRECT_KEY, roleGroupOf } from "@/lib/owner/definitions";
import { canonicalId } from "@/lib/owner/merged";

const TTL_MS = 5 * 60_000;
let cache = { at: 0, map: new Map() };

// duplicate id → survivor id
export async function mergedMap() {
  if (Date.now() - cache.at > TTL_MS) {
    const rows = await Employee.find({ mergedInto: { $ne: null } }).select("mergedInto").lean();
    cache = { at: Date.now(), map: new Map(rows.map((r) => [String(r._id), String(r.mergedInto)])) };
  }
  return cache.map;
}

// Every id that stands for this employee: their own and the duplicates merged into them.
// id "direct": every direct-clinic record (definitions.js), so a "Direct clinic patients" row can be opened.
export async function employeeIds(id) {
  const map = await mergedMap();
  const mains = id === DIRECT_KEY ? DIRECT_CLINIC_EMPLOYEE_IDS : [canonicalId(map, id)];
  const ids = mains.flatMap((main) => [main, ...[...map.keys()].filter((d) => canonicalId(map, d) === main)]);
  return ids.map((x) => Employee.schema.path("_id").cast(x));
}

// ids (any, with duplicates) → { of(id) → { id, name, code, role, branch, active } | null }
export async function employeeLookup(ids) {
  const map = await mergedMap();
  const wanted = [...new Set(ids.filter(Boolean).map((id) => canonicalId(map, id)))];
  const rows = wanted.length ? await Employee.find({ _id: { $in: wanted } }).select("name employeeId role branch isactive tlName").lean() : [];
  const byId = new Map(rows.map((e) => [String(e._id), { id: String(e._id), name: e.name, code: e.employeeId || "", role: e.role || "", branch: e.branch || "", tl: (e.tlName || "").trim(), active: !!e.isactive }]));
  return {
    of(id) {
      if (!id) return null;
      const main = canonicalId(map, id);
      return byId.get(main) || { id: main, name: "Deleted employee", code: "", role: "", branch: "", tl: "", active: false };
    },
  };
}

// ── Sales teams ──
// TLs are typed in as names on each employee: the key ignores case and extra spaces. NO_TL: no team leader recorded.
export const NO_TL = "none";
export const tlKey = (name) => String(name || "").trim().replace(/\s+/g, " ").toLowerCase() || NO_TL;
// Every employee id (merged duplicates included) of one team's agents, left or not.
export async function teamIds(tl) {
  const key = tlKey(tl), map = await mergedMap();
  const staff = await Employee.find({ mergedInto: null, _id: { $nin: DIRECT_CLINIC_EMPLOYEE_IDS } }).select("role tlName").lean();
  const main = new Set(staff.filter((e) => ["agents", "management"].includes(roleGroupOf(e.role)) && tlKey(e.tlName) === key).map((e) => String(e._id)));
  return [...main, ...[...map.keys()].filter((d) => main.has(canonicalId(map, d)))].map((x) => Employee.schema.path("_id").cast(x));
}
