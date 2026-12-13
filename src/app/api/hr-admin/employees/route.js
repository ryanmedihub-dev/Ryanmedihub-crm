import { NextResponse } from "next/server";
import { withDB } from "@/lib/withDB";
import { requireSession } from "@/lib/apiGuard";
import { escapeRegex } from "@/lib/escapeRegex";
import { NAME_COLLATION } from "@/lib/sortOptions";
import { documentProgress } from "@/constants/hrDocuments";
import Employee from "@/models/Employee";
import Onboarding from "@/models/Onboarding";

const SORTS = { name: { name: 1 }, employeeId: { employeeId: 1 }, dateOfJoining: { dateOfJoining: -1 }, newest: { createdAt: -1 } };

// HR view of employees: no finance or patient columns. Filters: search, branch, designation,
// status (active|inactive), documents (complete|incomplete|none), offer (issued|not_issued).
export const GET = withDB(async (req) => {
  const { error } = await requireSession(["hr-admin", "super-admin"]);
  if (error) return error;

  const sp = new URL(req.url).searchParams;
  const page = Math.max(1, parseInt(sp.get("page") || "1", 10) || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt(sp.get("pageSize") || "25", 10) || 25));

  const q = { mergedInto: null };
  const search = sp.get("search")?.trim();
  if (search) {
    const rx = { $regex: escapeRegex(search), $options: "i" };
    q.$or = [{ name: rx }, { phone: rx }, { email: rx }, { employeeId: rx }];
  }
  if (sp.get("branch")) q.branch = sp.get("branch");
  if (sp.get("designation")) q.role = { $regex: `^${escapeRegex(sp.get("designation"))}$`, $options: "i" };
  if (sp.get("status") === "active") q.isactive = true;
  if (sp.get("status") === "inactive") q.isactive = false;
  const docs = sp.get("documents") || sp.get("docs");
  if (docs === "complete") q.documentsComplete = true;
  if (docs === "incomplete") Object.assign(q, { onboarding: { $ne: null }, documentsComplete: { $ne: true } });
  if (docs === "none") q.onboarding = null;
  const offer = sp.get("offer");
  if (offer === "issued") q.offerLetterIssuedAt = { $ne: null };
  if (offer === "not_issued" || offer === "none") q.offerLetterIssuedAt = null;

  const sort = SORTS[sp.get("sort")] || SORTS.name;
  const [rows, total, designations] = await Promise.all([
    Employee.find(q)
      .select("name phone email employeeId role branch isactive dateOfJoining onboarding documentsComplete offerLetterIssuedAt createdAt")
      .sort(sort)
      .collation(NAME_COLLATION)
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .lean(),
    Employee.countDocuments(q),
    Employee.distinct("role", { mergedInto: null }),
  ]);

  const obs = await Onboarding.find({ _id: { $in: rows.map((r) => r.onboarding).filter(Boolean) } })
    .select("status documents.required documents.status")
    .lean();
  const byId = new Map(obs.map((o) => [String(o._id), o]));

  return NextResponse.json({
    success: true,
    rows: rows.map((e) => {
      const o = e.onboarding ? byId.get(String(e.onboarding)) : null;
      return { ...e, onboardingStatus: o?.status || null, progress: o ? documentProgress(o.documents) : null };
    }),
    total,
    page,
    pageSize,
    designations: designations.filter(Boolean).sort((a, b) => a.localeCompare(b)),
  });
});
