import { NextResponse } from "next/server";
import { withDB } from "@/lib/withDB";
import { loadOnboardingByToken, portalRateLimit, portalError, serializeOnboardingForPortal } from "@/lib/hrOnboarding";
import Onboarding from "@/models/Onboarding";

export const dynamic = "force-dynamic";

// Public: the candidate's document portal. No session; the link token is the credential.
export const GET = withDB(async (req, { params }) => {
  const { token } = await params;
  if (!(await portalRateLimit(req, token, "read"))) return portalError("rate");
  const { onboarding, error } = await loadOnboardingByToken(token);
  if (error) return portalError(error);

  if (!onboarding.lastPortalVisitAt || Date.now() - onboarding.lastPortalVisitAt.getTime() > 5 * 60_000) {
    await Onboarding.updateOne({ _id: onboarding._id }, { $set: { lastPortalVisitAt: new Date() } });
  }
  return NextResponse.json({ success: true, data: serializeOnboardingForPortal(onboarding) });
});
