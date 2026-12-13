import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { withDB } from "@/lib/withDB";
import { requireSession } from "@/lib/apiGuard";
import Employee from "@/models/Employee";
import OfferLetter from "@/models/OfferLetter";
import Onboarding from "@/models/Onboarding";
import { mailLetter } from "@/lib/offerLetters";
import { hrActor } from "@/lib/hrOnboarding";

export const maxDuration = 60;

// Re-sends the stored PDF to the employee's current email.
export const POST = withDB(async (req, { params }) => {
  const { session, error } = await requireSession(["hr-admin", "super-admin"]);
  if (error) return error;
  const { id, letterId } = await params;
  const valid = mongoose.Types.ObjectId.isValid(id) && mongoose.Types.ObjectId.isValid(letterId);
  const [employee, letter] = valid
    ? await Promise.all([Employee.findById(id).lean(), OfferLetter.findOne({ _id: letterId, employee: id })])
    : [null, null];
  if (!employee || !letter) return NextResponse.json({ success: false, message: "Offer letter not found" }, { status: 404 });
  if (letter.status === "REVOKED") return NextResponse.json({ success: false, message: "This letter was revoked" }, { status: 409 });
  if (!employee.email) return NextResponse.json({ success: false, message: "Add an email to the employee first" }, { status: 400 });

  const mail = await mailLetter({ letter, employee });
  const actor = hrActor(session);
  if (letter.onboarding) {
    await Onboarding.updateOne({ _id: letter.onboarding }, {
      $push: {
        mailLog: { type: "OFFER_LETTER", to: mail.to, ok: mail.ok, messageId: mail.messageId, error: mail.error, sentBy: { name: actor.name, email: actor.email } },
        log: { action: `Offer letter v${letter.version} re-sent`, note: mail.ok ? mail.to : mail.error, performedBy: actor },
      },
    });
  }
  return NextResponse.json({ success: true, mail, letter });
});
