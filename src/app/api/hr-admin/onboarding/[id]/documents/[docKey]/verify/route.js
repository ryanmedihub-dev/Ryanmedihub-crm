import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { withDB } from "@/lib/withDB";
import { requireSession } from "@/lib/apiGuard";
import { hrActor, afterDocumentsChanged, serializeOnboardingForHr } from "@/lib/hrOnboarding";
import Onboarding from "@/models/Onboarding";

export const POST = withDB(async (req, { params }) => {
  const { session, error } = await requireSession(["hr-admin", "super-admin"]);
  if (error) return error;
  const { id, docKey } = await params;
  const onboarding = mongoose.Types.ObjectId.isValid(id) ? await Onboarding.findById(id) : null;
  const doc = onboarding?.documents.find((d) => d.key === docKey);
  if (!doc) return NextResponse.json({ success: false, message: "Document not found" }, { status: 404 });
  if (onboarding.status === "CANCELLED") return NextResponse.json({ success: false, message: "This onboarding was cancelled" }, { status: 409 });
  if (!doc.files.length) return NextResponse.json({ success: false, message: "Nothing uploaded to verify yet" }, { status: 400 });

  const actor = hrActor(session);
  doc.status = "VERIFIED";
  doc.rejectReason = undefined;
  doc.verifiedBy = { name: actor.name, email: actor.email };
  doc.verifiedAt = new Date();
  await afterDocumentsChanged(onboarding, { action: `Verified ${doc.label}`, performedBy: actor });
  return NextResponse.json({ success: true, onboarding: serializeOnboardingForHr(onboarding) });
});
