import Employee from "@/models/Employee";
import Transactions from "@/models/Transactions";
import { accountsForEntitySync, methodLabelsSync, methodsForEntitySync } from "@/lib/masterData";
import { ownerRoute } from "@/lib/owner/route";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

// GET /api/owner/options → the choices of the table filters.
export const GET = ownerRoute(async ({ ctx }) => {
  const labels = methodLabelsSync();
  const people = await Employee.find({ mergedInto: null }).select("name role branch isactive").sort({ name: 1 }).lean();
  return {
    procedures: Transactions.schema.path("procedure").enumValues,
    methods: methodsForEntitySync(ctx.entity, Object.keys(labels)).map((value) => ({ value, label: labels[value] })),
    accounts: accountsForEntitySync(ctx.entity),
    employees: people.map((e) => ({ id: String(e._id), name: e.name, role: e.role || "", branch: e.branch || "", active: !!e.isactive })),
  };
}, { cacheTtl: 300 });
