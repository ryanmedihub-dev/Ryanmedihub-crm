import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { withDB } from "@/lib/withDB";
import { requireSession } from "@/lib/apiGuard";
import { normalizePhone } from "@/lib/phone";
import { ALL_BRANCHES } from "@/lib/branches";
import { HR_DOCUMENTS } from "@/constants/hrDocuments";
import { buildChecklist, hrActor, sendOnboardingLink, serializeOnboardingForHr } from "@/lib/hrOnboarding";
import { documentProgress } from "@/constants/hrDocuments";
import { escapeRegex } from "@/lib/escapeRegex";
import Interviewer from "@/models/Interviewer";
import Onboarding from "@/models/Onboarding";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DOC_KEYS = new Set(HR_DOCUMENTS.map((d) => d.key));
const bad = (message, status = 400, extra = {}) => NextResponse.json({ success: false, message, ...extra }, { status });

// "Create profile & request documents" from the selection popup.
export const POST = withDB(async (req) => {
  const { session, error } = await requireSession(["hr-admin", "super-admin"]);
  if (error) return error;

  const { candidateId, documents = [], details = {}, sendEmail = true } = await req.json();
  if (!mongoose.Types.ObjectId.isValid(candidateId)) return bad("Candidate not found", 404);
  const candidate = await Interviewer.findById(candidateId);
  if (!candidate) return bad("Candidate not found", 404);

  const existing = await Onboarding.findOne({ candidate: candidate._id, status: { $ne: "CANCELLED" } }).select("_id").lean();
  if (existing) return bad("This candidate already has an onboarding profile", 409, { onboardingId: String(existing._id) });

  const email = String(details.email ?? candidate.email ?? "").trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return bad("A valid email is required: the upload link is sent there");
  if (!Array.isArray(documents) || !documents.length) return bad("Pick at least one document to request");
  if (documents.some((k) => !DOC_KEYS.has(k))) return bad("Unknown document in the checklist");
  const branch = details.branch || undefined;
  if (branch && !ALL_BRANCHES.includes(branch)) return bad("Invalid branch");
  const salary = Number(details.monthlySalary ?? candidate.finalSalary) || 0;
  if (salary < 0) return bad("Salary cannot be negative");

  if (candidate.status !== "Selected") {
    candidate.status = "Selected";
    await candidate.save();
  }

  const actor = hrActor(session);
  const onboarding = new Onboarding({
    candidate: candidate._id,
    source: "CANDIDATE",
    details: {
      name: String(details.name || candidate.name || "").trim(),
      email,
      phone: normalizePhone(details.phone ?? candidate.phone) || "",
      designation: String(details.designation || candidate.position || "").trim(),
      branch,
      dateOfJoining: details.dateOfJoining || undefined,
      monthlySalary: salary > 0 ? salary : undefined,
    },
    documents: buildChecklist(candidate, documents),
    createdBy: actor,
    log: [{ action: "Profile created", note: `${documents.length} documents requested`, performedBy: actor }],
  });

  const mail = await sendOnboardingLink(onboarding, session, { send: sendEmail !== false });
  return NextResponse.json(
    { success: true, onboarding: serializeOnboardingForHr(onboarding), mail: sendEmail !== false ? mail : null },
    { status: 201 },
  );
});

const STATUSES = ["DOCS_PENDING", "DOCS_SUBMITTED", "EMPLOYEE_CREATED", "OFFER_ISSUED", "CANCELLED"];
const ACTIVE = { $nin: ["CANCELLED", "OFFER_ISSUED"] };

// Onboarding list: status (or "active"), search, branch, page, pageSize; counts per status for the tabs.
export const GET = withDB(async (req) => {
  const { error } = await requireSession(["hr-admin", "super-admin"]);
  if (error) return error;

  const sp = new URL(req.url).searchParams;
  const status = sp.get("status") || "active";
  const page = Math.max(1, parseInt(sp.get("page") || "1", 10) || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt(sp.get("pageSize") || "25", 10) || 25));

  const base = {};
  if (sp.get("branch")) base["details.branch"] = sp.get("branch");
  const search = sp.get("search")?.trim();
  if (search) {
    const rx = { $regex: escapeRegex(search), $options: "i" };
    base.$or = [{ "details.name": rx }, { "details.phone": rx }, { "details.email": rx }, { "details.employeeId": rx }];
  }
  const query = { ...base, status: status === "active" ? ACTIVE : STATUSES.includes(status) ? status : ACTIVE };

  const [rows, total, byStatus] = await Promise.all([
    Onboarding.find(query)
      .sort({ updatedAt: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .select("details status documents.required documents.status tokenExpiresAt mailLog candidate employee updatedAt createdAt")
      .populate("candidate", "position")
      .lean(),
    Onboarding.countDocuments(query),
    Onboarding.aggregate([{ $match: base }, { $group: { _id: "$status", n: { $sum: 1 } } }]),
  ]);

  const counts = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  for (const s of byStatus) if (s._id in counts) counts[s._id] = s.n;
  counts.active = counts.DOCS_PENDING + counts.DOCS_SUBMITTED + counts.EMPLOYEE_CREATED;

  return NextResponse.json({
    success: true,
    rows: rows.map((o) => {
      const last = o.mailLog?.[o.mailLog.length - 1];
      return {
        _id: o._id,
        details: o.details,
        status: o.status,
        progress: documentProgress(o.documents),
        tokenExpiresAt: o.status === "CANCELLED" ? null : o.tokenExpiresAt,
        lastMail: last ? { type: last.type, ok: last.ok, error: last.error, sentAt: last.sentAt } : null,
        position: o.candidate?.position || "",
        employee: o.employee || null,
        updatedAt: o.updatedAt,
      };
    }),
    total,
    page,
    pageSize,
    counts,
  });
});
