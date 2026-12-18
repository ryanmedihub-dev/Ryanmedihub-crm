import Employee from "@/models/Employee";
import Patient from "@/models/Patient";
import { escapeRegex } from "@/lib/escapeRegex";
import { ownerRoute } from "@/lib/owner/route";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

// GET /api/owner/search?q= → patients and staff. Both are shared by the two sets of books.
export const GET = ownerRoute(async ({ query }) => {
  const q = (query.q || "").trim().slice(0, 60);
  if (q.length < 2) return { patients: [], staff: [] };
  const name = { $regex: escapeRegex(q), $options: "i" };
  const digits = /^[\d\s+()-]+$/.test(q) ? q.replace(/\D/g, "").slice(-10) : "";

  const [patients, staff] = await Promise.all([
    Patient.find(digits ? { "personal.phoneNormalized": { $regex: digits } } : { "personal.name": name })
      .select("personal.name personal.phone personal.branch ops.status").sort({ "personal.visitDate": -1 }).limit(8).lean(),
    Employee.find({ mergedInto: null, $or: [{ name }, { employeeId: name }] })
      .select("name employeeId role branch isactive").sort({ isactive: -1, name: 1 }).limit(8).lean(),
  ]);
  return {
    patients: patients.map((p) => ({ id: String(p._id), name: p.personal?.name || "", phone: p.personal?.phone || "", branch: p.personal?.branch || "", status: p.ops?.status || "" })),
    staff: staff.map((e) => ({ id: String(e._id), name: e.name, employeeId: e.employeeId || "", role: e.role || "", branch: e.branch || "", active: !!e.isactive })),
  };
}, { cacheTtl: 0 });
