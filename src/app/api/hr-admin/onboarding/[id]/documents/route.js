import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { withDB } from "@/lib/withDB";
import { requireSession } from "@/lib/apiGuard";
import { hrActor, addOnboardingFile, removeOnboardingFile, afterDocumentsChanged, serializeOnboardingForHr } from "@/lib/hrOnboarding";
import Onboarding from "@/models/Onboarding";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ROLES = ["hr-admin", "super-admin"];
const fail = (err) => NextResponse.json({ success: false, message: err.message || "Something went wrong" }, { status: err.status || 500 });

async function load(params) {
  const { id } = await params;
  return mongoose.Types.ObjectId.isValid(id) ? Onboarding.findById(id) : null;
}

// HR uploads on the candidate's behalf (paper copies handed over).
export const POST = withDB(async (req, { params }) => {
  const { session, error } = await requireSession(ROLES);
  if (error) return error;
  const onboarding = await load(params);
  if (!onboarding) return NextResponse.json({ success: false, message: "Onboarding not found" }, { status: 404 });
  if (onboarding.status === "CANCELLED") return NextResponse.json({ success: false, message: "This onboarding was cancelled" }, { status: 409 });

  try {
    const form = await req.formData();
    const actor = hrActor(session);
    const doc = await addOnboardingFile(onboarding, {
      docKey: String(form.get("docKey") || ""),
      file: form.get("file"),
      uploadedBy: "HR",
      uploadedByName: actor.name,
    });
    await afterDocumentsChanged(onboarding, { action: `HR uploaded ${doc.label}`, performedBy: actor });
    return NextResponse.json({ success: true, onboarding: serializeOnboardingForHr(onboarding) });
  } catch (err) {
    if (!err.status) console.error("[hr-admin] upload failed:", err);
    return fail(err);
  }
});

// HR may remove any file on a non-verified item; super-admin also on verified items.
export const DELETE = withDB(async (req, { params }) => {
  const { session, error } = await requireSession(ROLES);
  if (error) return error;
  const onboarding = await load(params);
  if (!onboarding) return NextResponse.json({ success: false, message: "Onboarding not found" }, { status: 404 });

  try {
    const { docKey, fileId } = await req.json();
    const actor = hrActor(session);
    const doc = await removeOnboardingFile(onboarding, {
      docKey: String(docKey || ""), fileId, by: "HR", allowVerified: session.user.role === "super-admin",
    });
    await afterDocumentsChanged(onboarding, { action: `HR removed a file from ${doc.label}`, performedBy: actor });
    return NextResponse.json({ success: true, onboarding: serializeOnboardingForHr(onboarding) });
  } catch (err) {
    if (!err.status) console.error("[hr-admin] delete failed:", err);
    return fail(err);
  }
});
