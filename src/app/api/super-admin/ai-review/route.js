import { NextResponse } from "next/server";
import connectDB from "@/lib/db";
import { requireSession } from "@/lib/apiGuard";
import PatientAiReview from "@/models/PatientAiReview";
import "@/models/Employee";
import { collectFinished, pendingPatientIds, reviewPatient } from "@/lib/aiReview";

export const maxDuration = 300;
const ROLES = ["super-admin", "owner"];
const BUDGET_MS = 200_000; // start as many jobs as fit; each just downloads photos and queues an OpenAI background job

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

  const [rows, total, stats, pending] = await Promise.all([
    PatientAiReview.find(query)
      .sort({ updatedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate({ path: "patient", select: PATIENT_FIELDS, populate: { path: "surgery.doctor", select: "name" } })
      .lean(),
    PatientAiReview.countDocuments(query),
    PatientAiReview.aggregate([{ $group: { _id: { $cond: [{ $eq: ["$status", "done"] }, "$rating", "$status"] }, n: { $sum: 1 } } }]),
    pendingPatientIds(),
  ]);

  return NextResponse.json({ success: true, rows, total, stats, pending: pending.length });
}

// { patientId } → re-run one case.  { pending: true } → start reviews for every un-reviewed case that fits the time budget.
export async function POST(req) {
  const { error } = await requireSession(ROLES);
  if (error) return error;
  const body = await req.json().catch(() => ({}));

  if (body.patientId) {
    const r = await reviewPatient(body.patientId, { force: true });
    return NextResponse.json({ success: !r?.skipped, result: r, message: r?.skipped });
  }
  if (body.pending) {
    const t0 = Date.now();
    const ids = await pendingPatientIds();
    let started = 0, failed = 0;
    for (const id of ids) {
      if (Date.now() - t0 > BUDGET_MS) break;
      const r = await reviewPatient(id);
      if (r?.status === "processing") started++;
      else if (r?.status === "failed") failed++;
    }
    return NextResponse.json({ success: true, started, failed, left: ids.length - started - failed });
  }
  return NextResponse.json({ success: false, message: "Nothing to do" }, { status: 400 });
}
