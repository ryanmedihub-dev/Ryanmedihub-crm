import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { withDB } from "@/lib/withDB";
import { requireSession } from "@/lib/apiGuard";
import { hrActor, serializeOnboardingForHr } from "@/lib/hrOnboarding";
import Onboarding from "@/models/Onboarding";
import { cacheInvalidate } from "@/lib/cache";

// Cancels the onboarding and kills the upload link. Files are kept.
export const POST = withDB(async (req, { params }) => {
  const { session, error } = await requireSession(["hr-admin", "super-admin"]);
  if (error) return error;
  const { id } = await params;
  const onboarding = mongoose.Types.ObjectId.isValid(id) ? await Onboarding.findById(id) : null;
  if (!onboarding) return NextResponse.json({ success: false, message: "Onboarding not found" }, { status: 404 });
  if (onboarding.status === "CANCELLED") return NextResponse.json({ success: false, message: "Already cancelled" }, { status: 409 });
  if (onboarding.employee || ["EMPLOYEE_CREATED", "OFFER_ISSUED"].includes(onboarding.status)) {
    return NextResponse.json({ success: false, message: "The employee already exists. Deactivate the employee instead." }, { status: 409 });
  }

  const { reason } = await req.json().catch(() => ({}));
  const why = String(reason || "").trim().slice(0, 300);
  if (!why) return NextResponse.json({ success: false, message: "A reason is required", errors: { reason: "A reason is required" } }, { status: 400 });

  onboarding.status = "CANCELLED";
  onboarding.cancelledReason = why;
  onboarding.tokenHash = undefined;
  onboarding.tokenExpiresAt = undefined;
  onboarding.log.push({ action: "Onboarding cancelled", note: why, performedBy: hrActor(session) });
  await onboarding.save();
  await cacheInvalidate("hr-admin");
  return NextResponse.json({ success: true, onboarding: serializeOnboardingForHr(onboarding) });
});
