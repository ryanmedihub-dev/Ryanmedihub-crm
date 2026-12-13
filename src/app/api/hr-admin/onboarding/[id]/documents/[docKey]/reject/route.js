import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { withDB } from "@/lib/withDB";
import { requireSession } from "@/lib/apiGuard";
import { hrActor, afterDocumentsChanged, sendOnboardingLink, serializeOnboardingForHr } from "@/lib/hrOnboarding";
import Onboarding from "@/models/Onboarding";

// Body { reason (5–300 chars), notify? } — notify emails a reminder with a NEW link.
export const POST = withDB(async (req, { params }) => {
  const { session, error } = await requireSession(["hr-admin", "super-admin"]);
  if (error) return error;
  const { id, docKey } = await params;
  const onboarding = mongoose.Types.ObjectId.isValid(id) ? await Onboarding.findById(id) : null;
  const doc = onboarding?.documents.find((d) => d.key === docKey);
  if (!doc) return NextResponse.json({ success: false, message: "Document not found" }, { status: 404 });
  if (onboarding.status === "CANCELLED") return NextResponse.json({ success: false, message: "This onboarding was cancelled" }, { status: 409 });

  const { reason, notify } = await req.json().catch(() => ({}));
  const why = String(reason || "").trim();
  if (why.length < 5 || why.length > 300) {
    return NextResponse.json({ success: false, message: "Give a reason of 5 to 300 characters", errors: { reason: "Give a reason of 5 to 300 characters" } }, { status: 400 });
  }

  const actor = hrActor(session);
  doc.status = "REJECTED";
  doc.rejectReason = why;
  doc.verifiedBy = undefined;
  doc.verifiedAt = undefined;
  await afterDocumentsChanged(onboarding, { action: `Rejected ${doc.label}`, note: why, performedBy: actor });

  const mail = notify ? await sendOnboardingLink(onboarding, session, { mailType: "DOC_REJECTED" }) : null;
  return NextResponse.json({ success: true, onboarding: serializeOnboardingForHr(onboarding), mail });
});
