import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { withDB } from "@/lib/withDB";
import { requireSession } from "@/lib/apiGuard";
import { normalizePhone } from "@/lib/phone";
import { ALL_BRANCHES } from "@/lib/branches";
import { HR_DOCUMENTS } from "@/constants/hrDocuments";
import { buildChecklist, hrActor, sendOnboardingLink, serializeOnboardingForHr } from "@/lib/hrOnboarding";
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
