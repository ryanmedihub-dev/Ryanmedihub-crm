import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { withDB } from "@/lib/withDB";
import { requireSession } from "@/lib/apiGuard";
import { cacheInvalidate } from "@/lib/cache";
import { normalizeEmployeeRoleForSave } from "@/constants/employeeRoles";
import { documentsComplete } from "@/constants/hrDocuments";
import {
  hrActor, cleanDetails, findEmployeeIdClash, findDuplicatePerson, personalToProfile, serializeOnboardingForHr,
} from "@/lib/hrOnboarding";
import Onboarding from "@/models/Onboarding";
import Employee from "@/models/Employee";
import Interviewer from "@/models/Interviewer";

// Body: the reviewed details (re-validated here) + confirmDuplicate?.
export const POST = withDB(async (req, { params }) => {
  const { session, error } = await requireSession(["hr-admin", "super-admin"]);
  if (error) return error;
  const { id } = await params;
  const onboarding = mongoose.Types.ObjectId.isValid(id) ? await Onboarding.findById(id) : null;
  if (!onboarding) return NextResponse.json({ success: false, message: "Onboarding not found" }, { status: 404 });
  if (onboarding.status === "CANCELLED") {
    return NextResponse.json({ success: false, message: "This onboarding was cancelled" }, { status: 409 });
  }
  if (onboarding.employee) {
    return NextResponse.json({ success: false, message: "The employee already exists", employeeId: String(onboarding.employee) }, { status: 409 });
  }

  const body = await req.json().catch(() => ({}));
  // Anything not sent falls back to what's saved on the profile.
  const saved = onboarding.details?.toObject ? onboarding.details.toObject() : onboarding.details || {};
  const { details, errors } = cleanDetails({ ...saved, ...(body.details || body) }, { strict: true });
  if (!errors.employeeId) {
    const clash = await findEmployeeIdClash(details.employeeId);
    if (clash) errors.employeeId = `Already used by ${clash.name}`;
  }
  if (Object.keys(errors).length) {
    return NextResponse.json({ success: false, message: "Please fix the highlighted fields", errors }, { status: errors.employeeId?.startsWith("Already") ? 409 : 400 });
  }

  if (!body.confirmDuplicate) {
    const dup = await findDuplicatePerson(details);
    if (dup) {
      return NextResponse.json({
        success: false,
        message: `A team member with this ${dup.email === details.email ? "email" : "phone"} already exists`,
        duplicate: { _id: dup._id, name: dup.name, employeeId: dup.employeeId },
      }, { status: 409 });
    }
  }

  const actor = hrActor(session);
  const salary = Number(details.monthlySalary) || 0;
  const write = async (dbSession) => {
    const opts = dbSession ? { session: dbSession } : {};
    const employee = new Employee({
      name: details.name,
      phone: details.phone,
      email: details.email,
      employeeId: details.employeeId,
      role: normalizeEmployeeRoleForSave(details.designation),
      branch: details.branch,
      isactive: true,
      dateOfJoining: details.dateOfJoining || null,
      reportingTo: details.reportingTo || "",
      profile: personalToProfile(onboarding.personal),
      onboarding: onboarding._id,
      documentsComplete: documentsComplete(onboarding.documents),
      salaryStructure: salary > 0
        ? { baseSalary: salary, salaryType: "Monthly", effectiveFrom: details.dateOfJoining || new Date() }
        : undefined,
    });
    await employee.save(opts);

    for (const [k, v] of Object.entries(details)) onboarding.set(`details.${k}`, v);
    onboarding.employee = employee._id;
    onboarding.status = "EMPLOYEE_CREATED";
    onboarding.log.push({ action: `Employee created (${details.employeeId})`, performedBy: actor });
    await onboarding.save(opts);

    if (onboarding.candidate) {
      await Interviewer.updateOne({ _id: onboarding.candidate }, { $set: { hiredEmployeeId: employee._id, status: "Selected" } }, opts);
    }
    return employee;
  };

  let employee;
  const dbSession = await mongoose.startSession();
  try {
    await dbSession.withTransaction(async () => { employee = await write(dbSession); });
  } catch (err) {
    // Standalone MongoDB (no replica set): no transactions, write in order instead.
    const noTxn = err?.code === 20 || /Transaction numbers are only allowed|replica set/i.test(err?.message || "");
    if (!noTxn) throw err;
    onboarding.employee = null;
    employee = await write(null);
  } finally {
    await dbSession.endSession();
  }

  await cacheInvalidate("employees", "owner", "patients", "hr-admin");
  const fresh = await Onboarding.findById(id).populate("candidate", "-__v").populate("employee", "_id name employeeId isactive");
  return NextResponse.json({ success: true, employee, onboarding: serializeOnboardingForHr(fresh) }, { status: 201 });
});
