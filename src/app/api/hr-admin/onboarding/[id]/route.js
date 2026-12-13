import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { withDB } from "@/lib/withDB";
import { requireSession } from "@/lib/apiGuard";
import { cacheInvalidate } from "@/lib/cache";
import { HR_DOCUMENTS } from "@/constants/hrDocuments";
import {
  hrActor, serializeOnboardingForHr, cleanDetails, cleanPersonal, personalToProfile, afterDocumentsChanged, findEmployeeIdClash,
} from "@/lib/hrOnboarding";
import Onboarding from "@/models/Onboarding";
import Employee from "@/models/Employee";

const ROLES = ["hr-admin", "super-admin"];
const notFound = () => NextResponse.json({ success: false, message: "Onboarding not found" }, { status: 404 });

async function loadFull(id) {
  return Onboarding.findById(id)
    .populate("candidate", "-__v")
    .populate("employee", "_id name employeeId isactive");
}

export const GET = withDB(async (req, { params }) => {
  const { error } = await requireSession(ROLES);
  if (error) return error;
  const { id } = await params;
  const onboarding = mongoose.Types.ObjectId.isValid(id) ? await loadFull(id) : null;
  if (!onboarding) return notFound();
  return NextResponse.json({ success: true, onboarding: serializeOnboardingForHr(onboarding) });
});

/**
 * Body (any of): details {…}, personal {…}, addDocument "KEY", removeDocument "KEY".
 * Details lock once the employee exists (edit the employee profile instead).
 */
export const PATCH = withDB(async (req, { params }) => {
  const { session, error } = await requireSession(ROLES);
  if (error) return error;
  const { id } = await params;
  const onboarding = mongoose.Types.ObjectId.isValid(id) ? await Onboarding.findById(id) : null;
  if (!onboarding) return notFound();
  if (onboarding.status === "CANCELLED") {
    return NextResponse.json({ success: false, message: "This onboarding was cancelled" }, { status: 409 });
  }

  const body = await req.json().catch(() => ({}));
  const actor = hrActor(session);
  const changes = [];

  if (body.details) {
    if (onboarding.employee) {
      return NextResponse.json({ success: false, message: "The employee already exists: edit details on the employee profile" }, { status: 409 });
    }
    const { details, errors } = cleanDetails(body.details);
    if (!errors.employeeId && details.employeeId) {
      const clash = await findEmployeeIdClash(details.employeeId);
      if (clash) errors.employeeId = `Already used by ${clash.name}`;
    }
    if (Object.keys(errors).length) return NextResponse.json({ success: false, message: "Please fix the highlighted fields", errors }, { status: 400 });
    for (const [k, v] of Object.entries(details)) onboarding.set(`details.${k}`, v);
    changes.push("Details updated");
  }

  if (body.personal) {
    const { personal, error: invalid } = cleanPersonal(body.personal);
    if (invalid) return NextResponse.json({ success: false, message: invalid, errors: { dob: invalid } }, { status: 400 });
    onboarding.personal = { ...personal, submittedAt: onboarding.personal?.submittedAt };
    if (onboarding.employee) {
      await Employee.updateOne({ _id: onboarding.employee }, { $set: { profile: personalToProfile(personal) } });
      await cacheInvalidate("employees");
    }
    changes.push("Personal details updated");
  }

  if (body.addDocument) {
    const meta = HR_DOCUMENTS.find((d) => d.key === body.addDocument);
    if (!meta) return NextResponse.json({ success: false, message: "Unknown document" }, { status: 400 });
    const existing = onboarding.documents.find((d) => d.key === meta.key);
    if (existing) existing.required = true;
    else onboarding.documents.push({ key: meta.key, label: meta.label, required: true, status: "PENDING", files: [] });
    changes.push(`Requested ${meta.label}`);
  }

  if (body.removeDocument) {
    const doc = onboarding.documents.find((d) => d.key === body.removeDocument);
    if (!doc) return NextResponse.json({ success: false, message: "Document not on the checklist" }, { status: 400 });
    if (doc.files.length) {
      return NextResponse.json({ success: false, message: "This document has files. Remove them first." }, { status: 409 });
    }
    onboarding.documents = onboarding.documents.filter((d) => d.key !== doc.key); // items have no _id
    changes.push(`Marked ${doc.label} not required`);
  }

  if (!changes.length) return NextResponse.json({ success: false, message: "Nothing to update" }, { status: 400 });
  await afterDocumentsChanged(onboarding, { action: changes.join(" · "), performedBy: actor });
  return NextResponse.json({ success: true, onboarding: serializeOnboardingForHr(await loadFull(id)) });
});
