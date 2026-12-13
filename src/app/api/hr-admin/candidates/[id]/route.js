import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { withDB } from "@/lib/withDB";
import { cacheInvalidate } from "@/lib/cache";
import { requireSession } from "@/lib/apiGuard";
import Interviewer from "@/models/Interviewer";
import { CANDIDATE_STATUSES, pickCandidateFields } from "@/lib/hrCandidates";

// Updates the interview form and/or status. Selecting does NOT start onboarding:
// the UI opens the "create profile & request documents" popup for that.
export const PATCH = withDB(async (req, { params }) => {
  const { error } = await requireSession(["hr-admin", "super-admin"]);
  if (error) return error;

  const { id } = await params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return NextResponse.json({ success: false, message: "Candidate not found" }, { status: 404 });
  }
  const body = await req.json();
  const update = pickCandidateFields(body);
  if ("status" in body) {
    if (!CANDIDATE_STATUSES.includes(body.status)) {
      return NextResponse.json({ success: false, message: "Invalid status" }, { status: 400 });
    }
    update.status = body.status;
  }
  if (("name" in update && !update.name?.trim()) || ("position" in update && !update.position?.trim())) {
    return NextResponse.json({ success: false, message: "Name and position are required" }, { status: 400 });
  }

  const candidate = await Interviewer.findByIdAndUpdate(id, update, { returnDocument: "after", runValidators: true })
    .populate("assignedHr", "name")
    .lean();
  if (!candidate) return NextResponse.json({ success: false, message: "Candidate not found" }, { status: 404 });
  await cacheInvalidate("hr-admin");
  return NextResponse.json({ success: true, candidate });
});
