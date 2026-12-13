import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { withDB } from "@/lib/withDB";
import { requireSession } from "@/lib/apiGuard";
import { HR_DOCUMENTS } from "@/constants/hrDocuments";
import { buildChecklist, hrActor, sendOnboardingLink, serializeOnboardingForHr } from "@/lib/hrOnboarding";
import Employee from "@/models/Employee";
import Onboarding from "@/models/Onboarding";

const DOC_KEYS = new Set(HR_DOCUMENTS.map((d) => d.key));

// Existing staff with no onboarding: create one (already EMPLOYEE_CREATED) and email the upload link.
export const POST = withDB(async (req, { params }) => {
  const { session, error } = await requireSession(["hr-admin", "super-admin"]);
  if (error) return error;
  const { id } = await params;
  const employee = mongoose.Types.ObjectId.isValid(id) ? await Employee.findOne({ _id: id, mergedInto: null }) : null;
  if (!employee) return NextResponse.json({ success: false, message: "Employee not found" }, { status: 404 });

  const existing = await Onboarding.findOne({ employee: employee._id, status: { $ne: "CANCELLED" } }).select("_id").lean();
  if (existing) {
    return NextResponse.json({ success: false, message: "Documents were already requested from this employee", onboardingId: String(existing._id) }, { status: 409 });
  }
  if (!employee.email) return NextResponse.json({ success: false, message: "Add an email to the employee first" }, { status: 400 });

  const { documents = [], sendEmail = true } = await req.json().catch(() => ({}));
  if (!Array.isArray(documents) || !documents.length || documents.some((k) => !DOC_KEYS.has(k))) {
    return NextResponse.json({ success: false, message: "Pick at least one document to request" }, { status: 400 });
  }

  const actor = hrActor(session);
  const onboarding = new Onboarding({
    employee: employee._id,
    source: "EXISTING_EMPLOYEE",
    status: "EMPLOYEE_CREATED",
    details: {
      name: employee.name, email: employee.email, phone: employee.phone, designation: employee.role,
      branch: employee.branch, employeeId: employee.employeeId, dateOfJoining: employee.dateOfJoining || undefined,
      reportingTo: employee.reportingTo, monthlySalary: employee.salaryStructure?.baseSalary || undefined,
    },
    documents: buildChecklist(null, documents),
    createdBy: actor,
    log: [{ action: "Documents requested from existing employee", note: `${documents.length} documents`, performedBy: actor }],
  });
  const mail = await sendOnboardingLink(onboarding, session, { send: sendEmail !== false });
  employee.onboarding = onboarding._id;
  employee.documentsComplete = false;
  await employee.save();

  return NextResponse.json({ success: true, onboarding: serializeOnboardingForHr(onboarding), mail: sendEmail !== false ? mail : null }, { status: 201 });
});
