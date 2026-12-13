import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { withDB } from "@/lib/withDB";
import { requireSession } from "@/lib/apiGuard";
import OfferLetter from "@/models/OfferLetter";
import { loadEmployeeForOffer, offerEligibility, offerDefaults, issueOfferLetter } from "@/lib/offerLetters";

export const maxDuration = 60;
const ROLES = ["hr-admin", "super-admin"];

async function load(params) {
  const { id } = await params;
  return mongoose.Types.ObjectId.isValid(id) ? loadEmployeeForOffer(id) : { employee: null };
}

export const GET = withDB(async (req, { params }) => {
  const { session, error } = await requireSession(ROLES);
  if (error) return error;
  const { employee, onboarding } = await load(params);
  if (!employee) return NextResponse.json({ success: false, message: "Employee not found" }, { status: 404 });

  const [defaults, letters] = await Promise.all([
    offerDefaults({ employee, onboarding }),
    OfferLetter.find({ employee: employee._id }).sort({ version: -1 }).lean(),
  ]);
  return NextResponse.json({
    success: true,
    eligibility: offerEligibility({ employee, onboarding, role: session.user.role }),
    defaults,
    letters,
    onboardingId: onboarding?._id || null,
  });
});

// Issue. Body: snapshot fields + overrideReason? + sendEmail (default true).
export const POST = withDB(async (req, { params }) => {
  const { session, error } = await requireSession(ROLES);
  if (error) return error;
  const { employee, onboarding } = await load(params);
  if (!employee) return NextResponse.json({ success: false, message: "Employee not found" }, { status: 404 });

  try {
    const body = await req.json().catch(() => ({}));
    const { letter, mail } = await issueOfferLetter({ employee, onboarding, session, body });
    return NextResponse.json({ success: true, letter, mail }, { status: 201 });
  } catch (err) {
    if (!err.status) throw err;
    return NextResponse.json({ success: false, message: err.message, errors: err.errors }, { status: err.status });
  }
});
