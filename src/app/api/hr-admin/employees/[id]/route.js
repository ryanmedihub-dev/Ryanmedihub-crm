import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { withDB } from "@/lib/withDB";
import { requireSession } from "@/lib/apiGuard";
import { cacheInvalidate } from "@/lib/cache";
import { normalizeEmployeeRoleForSave } from "@/constants/employeeRoles";
import { cleanDetails, cleanPersonal, personalToProfile, findEmployeeIdClash, serializeOnboardingForHr } from "@/lib/hrOnboarding";
import { documentProgress } from "@/constants/hrDocuments";
import Employee from "@/models/Employee";
import Onboarding from "@/models/Onboarding";
import OfferLetter from "@/models/OfferLetter";
import Interviewer from "@/models/Interviewer";

const ROLES = ["hr-admin", "super-admin"];
const FIELDS = "name phone email employeeId role branch isactive dateOfJoining reportingTo profile onboarding documentsComplete offerLetterIssuedAt createdAt updatedAt";

async function loadProfile(id) {
  const employee = await Employee.findOne({ _id: id, mergedInto: null }).select(FIELDS).lean();
  if (!employee) return null;
  const onboarding = employee.onboarding
    ? await Onboarding.findById(employee.onboarding).populate("candidate", "-__v").populate("employee", "_id name employeeId isactive")
    : null;
  const [letters, candidate] = await Promise.all([
    OfferLetter.find({ employee: employee._id }).sort({ version: -1 }).select("version status issuedAt issuedBy override overrideReason mail.ok mail.sentAt mail.to").lean(),
    onboarding?.candidate ? null : Interviewer.findOne({ hiredEmployeeId: employee._id }).lean(),
  ]);
  const ob = onboarding ? { ...serializeOnboardingForHr(onboarding), progress: documentProgress(onboarding.documents) } : null;
  return { employee, onboarding: ob, latestOffer: letters[0] || null, letters, candidate: (ob && typeof ob.candidate === "object" ? ob.candidate : null) || candidate || null };
}

export const GET = withDB(async (req, { params }) => {
  const { error } = await requireSession(ROLES);
  if (error) return error;
  const { id } = await params;
  const data = mongoose.Types.ObjectId.isValid(id) ? await loadProfile(id) : null;
  if (!data) return NextResponse.json({ success: false, message: "Employee not found" }, { status: 404 });
  return NextResponse.json({ success: true, ...data });
});

// Whitelist: identity, job, contact, isactive, profile. Never salary or incentive.
export const PATCH = withDB(async (req, { params }) => {
  const { error } = await requireSession(ROLES);
  if (error) return error;
  const { id } = await params;
  const employee = mongoose.Types.ObjectId.isValid(id) ? await Employee.findOne({ _id: id, mergedInto: null }) : null;
  if (!employee) return NextResponse.json({ success: false, message: "Employee not found" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  // Unchanged contact fields aren't re-validated, so old records with odd values stay editable.
  for (const k of ["phone", "email"]) if (k in body && String(body[k] ?? "").trim() === String(employee[k] ?? "")) delete body[k];
  const { details, errors } = cleanDetails(body);
  delete details.monthlySalary;
  if ("name" in details && !details.name) errors.name = "Name is required";
  if ("designation" in details && !details.designation) errors.designation = "Designation is required";
  if ("branch" in details && !details.branch) errors.branch = "Pick a branch";
  // Only a changed ID is checked: legacy duplicates (see check:hr-admin) must stay editable otherwise.
  if (!errors.employeeId && details.employeeId && details.employeeId.toLowerCase() !== String(employee.employeeId || "").toLowerCase()) {
    const clash = await findEmployeeIdClash(details.employeeId, employee._id);
    if (clash) errors.employeeId = `Already used by ${clash.name}`;
  }
  let profile;
  if (body.profile) {
    const { personal, error: invalid } = cleanPersonal(body.profile);
    if (invalid) errors.dob = invalid;
    else profile = personalToProfile(personal);
  }
  if (Object.keys(errors).length) return NextResponse.json({ success: false, message: "Please fix the highlighted fields", errors }, { status: 400 });

  for (const k of ["name", "phone", "email", "employeeId", "branch", "reportingTo"]) if (k in details) employee[k] = details[k] || (k === "branch" ? employee.branch : "");
  if ("designation" in details) employee.role = normalizeEmployeeRoleForSave(details.designation);
  if ("dateOfJoining" in details) employee.dateOfJoining = details.dateOfJoining || null;
  if (typeof body.isactive === "boolean") employee.isactive = body.isactive;
  if (profile) employee.profile = profile;
  await employee.save();

  await cacheInvalidate("employees", "owner", "patients", "hr-admin");
  return NextResponse.json({ success: true, ...(await loadProfile(id)) });
});
