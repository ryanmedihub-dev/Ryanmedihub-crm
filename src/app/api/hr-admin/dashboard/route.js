import { NextResponse } from "next/server";
import { withDB } from "@/lib/withDB";
import { requireSession } from "@/lib/apiGuard";
import { cached, cacheKey } from "@/lib/cache";
import { getISTStartOfDay, getISTEndOfDay } from "@/lib/dateHelpers";
import { documentProgress } from "@/constants/hrDocuments";
import Interviewer from "@/models/Interviewer";
import Onboarding from "@/models/Onboarding";
import Employee from "@/models/Employee";
import OfferLetter from "@/models/OfferLetter";

const DAY = 86_400_000;
const LIVE = { $nin: ["CANCELLED"] };
const istDay = (d = new Date()) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const pct = (cur, prev) => (prev > 0 ? Math.round(((cur - prev) / prev) * 100) : null);

async function periodCounts(start, end) {
  const range = { $gte: start, $lte: end };
  const cohort = { createdAt: range };
  const cohortIds = await Interviewer.find({ ...cohort, status: { $ne: "Applied" } }).distinct("_id");
  const [interviewed, selected, docsSubmitted, employeesCreated, offerCohort, offersIssued] = await Promise.all([
    cohortIds.length,
    Interviewer.countDocuments({ ...cohort, status: "Selected" }),
    Onboarding.countDocuments({ candidate: { $in: cohortIds }, status: LIVE, docsCompletedAt: { $ne: null } }),
    Employee.countDocuments({ createdAt: range, onboarding: { $ne: null }, mergedInto: null }),
    Onboarding.countDocuments({ candidate: { $in: cohortIds }, status: "OFFER_ISSUED" }),
    OfferLetter.countDocuments({ issuedAt: range }),
  ]);
  const cohortEmployees = await Onboarding.countDocuments({ candidate: { $in: cohortIds }, employee: { $ne: null } });
  return {
    interviewed, selected, employeesCreated, offersIssued,
    funnel: [
      { stage: "Interviewed", n: interviewed },
      { stage: "Selected", n: selected },
      { stage: "Docs submitted", n: docsSubmitted },
      { stage: "Employee created", n: cohortEmployees },
      { stage: "Offer issued", n: offerCohort },
    ],
  };
}

const pick = (o) => ({ _id: o._id, name: o.details?.name || "Unnamed", designation: o.details?.designation || "", status: o.status });

async function build(from, to) {
  const start = getISTStartOfDay(from);
  const end = getISTEndOfDay(to);
  const span = end.getTime() - start.getTime() + 1;
  const prevStart = new Date(start.getTime() - span);
  const prevEnd = new Date(start.getTime() - 1);
  const now = new Date();

  const reviewQuery = { status: LIVE, "documents.status": "UPLOADED", docsCompletedAt: { $ne: null } };
  const [cur, prev, inProgress, awaitingCount, awaitingReview, rejectedWaiting, expiring, mailFails, offerFails, noLetter, selectedNoOb, pipeline, recentForLog] =
    await Promise.all([
      periodCounts(start, end),
      periodCounts(prevStart, prevEnd),
      Onboarding.countDocuments({ status: { $in: ["DOCS_PENDING", "DOCS_SUBMITTED"] } }),
      Onboarding.countDocuments(reviewQuery),
      Onboarding.find(reviewQuery).sort({ updatedAt: -1 }).limit(50).select("details status").lean(),
      Onboarding.find({ status: LIVE, "documents.status": "REJECTED" }).sort({ updatedAt: -1 }).limit(50).select("details status").lean(),
      Onboarding.find({ status: { $in: ["DOCS_PENDING", "EMPLOYEE_CREATED"] }, docsCompletedAt: null, tokenExpiresAt: { $lte: new Date(now.getTime() + 2 * DAY) } })
        .sort({ tokenExpiresAt: 1 }).limit(50).select("details status tokenExpiresAt").lean(),
      Onboarding.find({ status: LIVE, mailLog: { $elemMatch: { ok: false, sentAt: { $gte: new Date(now.getTime() - 7 * DAY) }, type: { $ne: "OFFER_LETTER" } } } })
        .limit(50).select("details status mailLog").lean(),
      OfferLetter.find({ status: "ISSUED", "mail.ok": false, "mail.sentAt": { $gte: new Date(now.getTime() - 7 * DAY) } }).limit(50).select("employee snapshot.name mail").lean(),
      Employee.find({ isactive: true, mergedInto: null, documentsComplete: true, offerLetterIssuedAt: null }).sort({ updatedAt: -1 }).limit(50).select("name employeeId role").lean(),
      (async () => {
        const started = await Onboarding.distinct("candidate", { status: LIVE, candidate: { $ne: null } });
        // Recent selections only: older "Selected" records predate onboarding.
        return Interviewer.find({ status: "Selected", _id: { $nin: started }, updatedAt: { $gte: new Date(now.getTime() - 60 * DAY) } })
          .sort({ updatedAt: -1 }).limit(50).lean();
      })(),
      Onboarding.find({ status: { $in: ["DOCS_PENDING", "DOCS_SUBMITTED", "EMPLOYEE_CREATED"] } }).sort({ updatedAt: -1 }).limit(8)
        .select("details status documents.required documents.status updatedAt").lean(),
      Onboarding.find({}).sort({ updatedAt: -1 }).limit(30).select("details.name log").lean(),
    ]);

  // Only failures that weren't followed by a successful send of the same kind.
  const failed = mailFails.filter((o) => {
    const last = [...o.mailLog].reverse().find((m) => m.type !== "OFFER_LETTER" && m.type !== "DOCS_RECEIVED_HR");
    return last && !last.ok;
  });

  const activity = recentForLog
    .flatMap((o) => (o.log || []).map((l) => ({ ...l, onboardingId: o._id, subject: o.details?.name || "" })))
    .sort((a, b) => new Date(b.performedAt) - new Date(a.performedAt))
    .slice(0, 10)
    .map((l) => ({ action: l.action, note: l.note, by: l.performedBy?.name || "Candidate", at: l.performedAt, subject: l.subject, onboardingId: l.onboardingId }));

  // Lists are fetched up to 50; "more" tells the UI to show 50+.
  const group = (key, title, action, list, map) => ({ key, title, action, total: list.length, more: list.length >= 50, rows: list.slice(0, 5).map(map) });

  return {
    period: { from, to },
    kpis: {
      interviewed: { value: cur.interviewed, trend: pct(cur.interviewed, prev.interviewed) },
      selected: { value: cur.selected, trend: pct(cur.selected, prev.selected) },
      inProgress: { value: inProgress },
      awaitingReview: { value: awaitingCount },
      employeesCreated: { value: cur.employeesCreated, trend: pct(cur.employeesCreated, prev.employeesCreated) },
      offersIssued: { value: cur.offersIssued, trend: pct(cur.offersIssued, prev.offersIssued) },
    },
    attention: [
      group("review", "Documents submitted, not yet reviewed", "Review", awaitingReview, pick),
      group("rejected", "Rejected documents waiting for the candidate", "Remind", rejectedWaiting, pick),
      group("expiring", "Upload links expiring or expired, documents pending", "Resend link", expiring, (o) => ({ ...pick(o), expiresAt: o.tokenExpiresAt })),
      group("mail", "Emails that failed (last 7 days)", "Retry", [
        ...failed.map((o) => ({ ...pick(o), kind: "onboarding", error: [...o.mailLog].reverse().find((m) => !m.ok)?.error })),
        ...offerFails.map((l) => ({ _id: l._id, employeeId: l.employee, name: l.snapshot?.name, kind: "offer", error: l.mail?.error })),
      ], (r) => r),
      group("offer", "Documents complete, no offer letter", "Issue offer letter", noLetter, (e) => ({ _id: e._id, name: e.name, designation: e.role, employeeCode: e.employeeId })),
      group("start", "Selected, onboarding not started", "Start onboarding", selectedNoOb, (c) => ({ _id: c._id, name: c.name, designation: c.position, candidate: c })),
    ].filter((g) => g.total > 0),
    funnel: cur.funnel,
    pipeline: pipeline.map((o) => ({ ...pick(o), progress: documentProgress(o.documents), updatedAt: o.updatedAt })),
    activity,
  };
}

export const GET = withDB(async (req) => {
  const { error } = await requireSession(["hr-admin", "super-admin"]);
  if (error) return error;
  const sp = new URL(req.url).searchParams;
  const today = istDay();
  const re = /^\d{4}-\d{2}-\d{2}$/;
  const from = re.test(sp.get("from") || "") ? sp.get("from") : `${today.slice(0, 8)}01`;
  const to = re.test(sp.get("to") || "") ? sp.get("to") : today;
  const data = await cached(cacheKey("hr-admin", { view: "dashboard", from, to }), 60, () => build(from, to));
  return NextResponse.json({ success: true, ...data });
});
