import { NextResponse } from "next/server";
import connectDB from "@/lib/db";
import { requireSession } from "@/lib/apiGuard";
import PatientAiReview from "@/models/PatientAiReview";
import Patient from "@/models/Patient";
import "@/models/Employee";
import { DAILY_LIMIT, collectFinished, notStartedIds, reviewPatient, usedToday } from "@/lib/aiReview";

export const maxDuration = 300;
const ROLES = ["super-admin", "owner"];

const PATIENT_FIELDS = "personal.name personal.branch documents.images surgery.surgeryDate surgery.technique surgery.graftsImplanted surgery.doctor";

export async function GET(req) {
  const { error } = await requireSession(ROLES);
  if (error) return error;
  await connectDB();

  const sp = new URL(req.url).searchParams;
  const page = Math.max(1, parseInt(sp.get("page") || "1"));
  const limit = Math.min(100, Math.max(1, parseInt(sp.get("limit") || "25")));
  const query = {};
  const rating = sp.get("rating");
  await collectFinished();
  if (rating === "failed") query.status = "failed";
  else if (rating === "processing") query.status = "processing";
  else if (rating) Object.assign(query, { status: "done", rating: Number(rating) });

  const doctor = { path: "surgery.doctor", select: "name" };
  const skip = (page - 1) * limit;
  const [reviews, reviewTotal, stats, waiting, used] = await Promise.all([
    rating === "waiting" ? [] : PatientAiReview.find(query)
      .sort({ updatedAt: -1, _id: 1 })
      .skip(skip)
      .limit(limit)
      .populate({ path: "patient", select: PATIENT_FIELDS, populate: doctor })
      .lean(),
    rating === "waiting" ? 0 : PatientAiReview.countDocuments(query),
    PatientAiReview.aggregate([{ $group: { _id: { $cond: [{ $eq: ["$status", "done"] }, "$rating", "$status"] }, n: { $sum: 1 } } }]),
    notStartedIds(),
    usedToday(),
  ]);

  // "All" lists the reviews first, then the cases nobody has started; "waiting" lists only those.
  const listWaiting = !rating || rating === "waiting";
  const from = Math.max(0, skip - reviewTotal);
  const ids = listWaiting ? waiting.slice(from, from + limit - reviews.length) : [];
  const patients = ids.length ? await Patient.find({ _id: { $in: ids } }).select(PATIENT_FIELDS).populate(doctor).lean() : [];
  const byId = new Map(patients.map((p) => [String(p._id), p]));
  const rows = [...reviews, ...ids.filter((id) => byId.has(String(id))).map((id) => ({ _id: `waiting-${id}`, status: "waiting", patient: byId.get(String(id)) }))];
  const total = reviewTotal + (listWaiting ? waiting.length : 0);

  return NextResponse.json({ success: true, rows, total, stats, waiting: waiting.length, today: { used, limit: DAILY_LIMIT } });
}

// { patientId } → start (or redo) the review of one case. There is deliberately no bulk start.
export async function POST(req) {
  const { error } = await requireSession(ROLES);
  if (error) return error;
  const body = await req.json().catch(() => ({}));

  if (body.patientId) {
    const r = await reviewPatient(body.patientId, { force: true });
    return NextResponse.json({ success: !r?.skipped, result: r, message: r?.skipped });
  }
  return NextResponse.json({ success: false, message: "Nothing to do" }, { status: 400 });
}
