import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { withDB } from "@/lib/withDB";
import { requireSession } from "@/lib/apiGuard";
import { sendOnboardingLink, serializeOnboardingForHr } from "@/lib/hrOnboarding";
import Onboarding from "@/models/Onboarding";

// New token + expiry, then the selection email (nothing uploaded yet) or a reminder.
// Body { send: false } only mints the link (for "Copy upload link"); the old link stops working either way.
export const POST = withDB(async (req, { params }) => {
  const { session, error } = await requireSession(["hr-admin", "super-admin"]);
  if (error) return error;

  const { id } = await params;
  const onboarding = mongoose.Types.ObjectId.isValid(id) ? await Onboarding.findById(id) : null;
  if (!onboarding) return NextResponse.json({ success: false, message: "Onboarding not found" }, { status: 404 });
  if (onboarding.status === "CANCELLED") {
    return NextResponse.json({ success: false, message: "This onboarding was cancelled" }, { status: 409 });
  }

  const { send = true } = await req.json().catch(() => ({}));
  const mail = await sendOnboardingLink(onboarding, session, { send: send !== false });
  return NextResponse.json({ success: true, onboarding: serializeOnboardingForHr(onboarding), mail });
});
