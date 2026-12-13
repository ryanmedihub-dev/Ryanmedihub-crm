import { NextResponse } from "next/server";
import { withDB } from "@/lib/withDB";
import { cacheInvalidate } from "@/lib/cache";
import { loadOnboardingByToken, portalRateLimit, portalError, serializeOnboardingForPortal, cleanPersonal } from "@/lib/hrOnboarding";
import Employee from "@/models/Employee";

export const dynamic = "force-dynamic";

// Public: the candidate's personal details (whitelisted fields only).
export const PUT = withDB(async (req, { params }) => {
  const { token } = await params;
  if (!(await portalRateLimit(req, token, "write"))) return portalError("rate");
  const { onboarding, error } = await loadOnboardingByToken(token);
  if (error) return portalError(error);

  const { personal, error: invalid } = cleanPersonal(await req.json().catch(() => ({})));
  if (invalid) return NextResponse.json({ success: false, message: invalid }, { status: 400 });

  onboarding.personal = { ...personal, submittedAt: new Date() };
  onboarding.log.push({ action: "Candidate saved personal details", performedBy: { name: "Candidate", role: "candidate" } });
  await onboarding.save();

  if (onboarding.employee) {
    await Employee.updateOne({ _id: onboarding.employee }, { $set: { profile: personal } });
    await cacheInvalidate("employees");
  }
  return NextResponse.json({ success: true, data: serializeOnboardingForPortal(onboarding) });
});
