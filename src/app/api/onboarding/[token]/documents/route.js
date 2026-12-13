import { NextResponse } from "next/server";
import { withDB } from "@/lib/withDB";
import {
  loadOnboardingByToken, portalRateLimit, portalError, serializeOnboardingForPortal,
  addOnboardingFile, removeOnboardingFile, afterDocumentsChanged,
} from "@/lib/hrOnboarding";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const CANDIDATE = { name: "Candidate", email: "", role: "candidate" };
const fail = (err) => NextResponse.json({ success: false, message: err.message || "Something went wrong" }, { status: err.status || 500 });

// Public: upload one file to one requested document.
export const POST = withDB(async (req, { params }) => {
  const { token } = await params;
  if (!(await portalRateLimit(req, token, "upload"))) return portalError("rate");
  const { onboarding, error } = await loadOnboardingByToken(token);
  if (error) return portalError(error);

  try {
    const form = await req.formData();
    const doc = await addOnboardingFile(onboarding, {
      docKey: String(form.get("docKey") || ""),
      file: form.get("file"),
      uploadedBy: "CANDIDATE",
      uploadedByName: onboarding.details?.name || "Candidate",
    });
    await afterDocumentsChanged(onboarding, { action: `Candidate uploaded ${doc.label}`, performedBy: CANDIDATE, notifyHr: true });
    return NextResponse.json({ success: true, data: serializeOnboardingForPortal(onboarding) });
  } catch (err) {
    if (!err.status) console.error("[portal] upload failed:", err);
    return fail(err);
  }
});

// Public: remove a file the candidate uploaded (not on verified items).
export const DELETE = withDB(async (req, { params }) => {
  const { token } = await params;
  if (!(await portalRateLimit(req, token, "write"))) return portalError("rate");
  const { onboarding, error } = await loadOnboardingByToken(token);
  if (error) return portalError(error);

  try {
    const { docKey, fileId } = await req.json();
    const doc = await removeOnboardingFile(onboarding, { docKey: String(docKey || ""), fileId, by: "CANDIDATE" });
    await afterDocumentsChanged(onboarding, { action: `Candidate removed a file from ${doc.label}`, performedBy: CANDIDATE, notifyHr: true });
    return NextResponse.json({ success: true, data: serializeOnboardingForPortal(onboarding) });
  } catch (err) {
    if (!err.status) console.error("[portal] delete failed:", err);
    return fail(err);
  }
});
