// Employees as the owner sees them: a merged duplicate counts as the employee who was kept.
import Employee from "@/models/Employee";
import { DIRECT_CLINIC_EMPLOYEE_IDS, DIRECT_KEY } from "@/lib/owner/definitions";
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
  const rows = wanted.length ? await Employee.find({ _id: { $in: wanted } }).select("name employeeId role branch isactive").lean() : [];
  const byId = new Map(rows.map((e) => [String(e._id), { id: String(e._id), name: e.name, code: e.employeeId || "", role: e.role || "", branch: e.branch || "", active: !!e.isactive }]));
  return {
    of(id) {
      if (!id) return null;
      const main = canonicalId(map, id);
      return byId.get(main) || { id: main, name: "Deleted employee", code: "", role: "", branch: "", active: false };
    },
  };
}
