import { NextResponse } from "next/server";
import { withDB } from "@/lib/withDB";
import { requireSession } from "@/lib/apiGuard";
import { escapeRegex } from "@/lib/escapeRegex";
import { getISTStartOfDay, getISTEndOfDay } from "@/lib/dateHelpers";
import OfferLetter from "@/models/OfferLetter";
import Employee from "@/models/Employee";

// Offer letters list + KPI strip. Filters: status, branch, override (yes|no), from, to, search.
export const GET = withDB(async (req) => {
  const { error } = await requireSession(["hr-admin", "super-admin"]);
  if (error) return error;

  const sp = new URL(req.url).searchParams;
  const page = Math.max(1, parseInt(sp.get("page") || "1", 10) || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt(sp.get("pageSize") || "25", 10) || 25));

  const q = {};
  if (["ISSUED", "SUPERSEDED", "REVOKED"].includes(sp.get("status"))) q.status = sp.get("status");
  if (sp.get("branch")) q["snapshot.branch"] = sp.get("branch");
  if (sp.get("override") === "yes") q.override = true;
  if (sp.get("override") === "no") q.override = { $ne: true };
  if (sp.get("from") || sp.get("to")) {
    q.issuedAt = {};
    if (sp.get("from")) q.issuedAt.$gte = getISTStartOfDay(sp.get("from"));
    if (sp.get("to")) q.issuedAt.$lte = getISTEndOfDay(sp.get("to"));
  }
  const search = sp.get("search")?.trim();
  if (search) {
    const rx = { $regex: escapeRegex(search), $options: "i" };
    q.$or = [{ "snapshot.name": rx }, { "snapshot.employeeId": rx }, { "snapshot.email": rx }];
  }

  // IST month start: the 1st of the current IST month at 00:00 IST.
  const istToday = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const monthStart = getISTStartOfDay(`${istToday.slice(0, 8)}01`);

  const [rows, total, issuedThisMonth, overridesThisMonth, emailFailures, completeNoLetter] = await Promise.all([
    OfferLetter.find(q).sort({ issuedAt: -1 }).skip((page - 1) * pageSize).limit(pageSize).lean(),
    OfferLetter.countDocuments(q),
    OfferLetter.countDocuments({ issuedAt: { $gte: monthStart } }),
    OfferLetter.countDocuments({ issuedAt: { $gte: monthStart }, override: true }),
    OfferLetter.countDocuments({ status: "ISSUED", "mail.ok": false }),
    Employee.countDocuments({ isactive: true, mergedInto: null, documentsComplete: true, offerLetterIssuedAt: null }),
  ]);

  return NextResponse.json({
    success: true,
    rows,
    total,
    page,
    pageSize,
    kpis: { issuedThisMonth, overridesThisMonth, emailFailures, completeNoLetter },
  });
});
