import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { withDB } from "@/lib/withDB";
import { requireSession } from "@/lib/apiGuard";
import Employee from "@/models/Employee";
import { cleanSnapshot } from "@/lib/offerLetters";
import { renderOfferLetterPdf } from "@/lib/offerLetterPdf";

// Draft PDF for the issue modal. Not stored, not emailed; allowed even when not eligible.
export const POST = withDB(async (req, { params }) => {
  const { error } = await requireSession(["hr-admin", "super-admin"]);
  if (error) return error;
  const { id } = await params;
  const employee = mongoose.Types.ObjectId.isValid(id) ? await Employee.findById(id).lean() : null;
  if (!employee) return NextResponse.json({ success: false, message: "Employee not found" }, { status: 404 });

  const { snapshot } = cleanSnapshot(await req.json().catch(() => ({})), employee, { forPreview: true });
  snapshot.refNo = "DRAFT";
  const bytes = await renderOfferLetterPdf(snapshot);
  return new NextResponse(Buffer.from(bytes), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": "inline; filename=\"offer-letter-preview.pdf\"", "Cache-Control": "no-store" },
  });
});
