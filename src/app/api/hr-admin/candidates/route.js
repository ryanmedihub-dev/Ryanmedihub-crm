import { NextResponse } from "next/server";
import { withDB } from "@/lib/withDB";
import { cacheInvalidate } from "@/lib/cache";
import { requireSession } from "@/lib/apiGuard";
import { escapeRegex } from "@/lib/escapeRegex";
import { getISTStartOfDay, getISTEndOfDay } from "@/lib/dateHelpers";
import { documentProgress } from "@/constants/hrDocuments";
import Interviewer from "@/models/Interviewer";
import Onboarding from "@/models/Onboarding";
import { CANDIDATE_STATUSES, pickCandidateFields } from "@/lib/hrCandidates";

const ROLES = ["hr-admin", "super-admin"];
const SORTS = { newest: { createdAt: -1 }, oldest: { createdAt: 1 }, name: { name: 1 }, interview: { interviewDate: -1 } };

export const GET = withDB(async (req) => {
  const { error } = await requireSession(ROLES);
  if (error) return error;

  const sp = new URL(req.url).searchParams;
  const status = sp.get("status");
  const search = sp.get("search")?.trim();
  const page = Math.max(1, parseInt(sp.get("page") || "1", 10) || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt(sp.get("pageSize") || "25", 10) || 25));

  // Same filter semantics as GET /api/hr/candidates (dates are IST days).
  const query = {};
  if (sp.get("source")) query.source = sp.get("source");
  if (sp.get("position")) query.position = { $regex: escapeRegex(sp.get("position")), $options: "i" };
  if (sp.get("from") || sp.get("to")) {
    query.createdAt = {};
    if (sp.get("from")) query.createdAt.$gte = getISTStartOfDay(sp.get("from"));
    if (sp.get("to")) query.createdAt.$lte = getISTEndOfDay(sp.get("to"));
  }
  if (search) {
    const rx = { $regex: escapeRegex(search), $options: "i" };
    query.$or = [{ name: rx }, { email: rx }, { phone: rx }, { position: rx }];
  }
  // Onboarding filter: none = no live onboarding, active = has one.
  const ob = sp.get("onboarding");
  if (ob === "none" || ob === "active") {
    const ids = await Onboarding.distinct("candidate", { status: { $ne: "CANCELLED" }, candidate: { $ne: null } });
    query._id = ob === "none" ? { $nin: ids } : { $in: ids };
  }

  const listQuery = status ? { ...query, status } : query;
  const [rows, total, byStatus, positions, sources] = await Promise.all([
    Interviewer.find(listQuery)
      .sort(SORTS[sp.get("sort")] || SORTS.newest)
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .populate("assignedHr", "name")
      .lean(),
    Interviewer.countDocuments(listQuery),
    Interviewer.aggregate([{ $match: query }, { $group: { _id: "$status", n: { $sum: 1 } } }]),
    Interviewer.distinct("position"),
    Interviewer.distinct("source"),
  ]);

  // Latest live onboarding per candidate on this page.
  const obs = await Onboarding.find({ candidate: { $in: rows.map((r) => r._id) }, status: { $ne: "CANCELLED" } })
    .sort({ createdAt: -1 })
    .select("candidate status documents.required documents.status")
    .lean();
  const obByCandidate = new Map();
  for (const o of obs) if (!obByCandidate.has(String(o.candidate))) obByCandidate.set(String(o.candidate), o);

  const counts = { all: 0, ...Object.fromEntries(CANDIDATE_STATUSES.map((s) => [s, 0])) };
  for (const s of byStatus) {
    counts.all += s.n;
    if (s._id in counts) counts[s._id] += s.n;
  }

  return NextResponse.json({
    success: true,
    rows: rows.map((r) => {
      const o = obByCandidate.get(String(r._id));
      return { ...r, onboarding: o ? { _id: o._id, status: o.status, progress: documentProgress(o.documents) } : null };
    }),
    total,
    page,
    pageSize,
    counts,
    positions: positions.filter(Boolean).sort(),
    sources: sources.filter(Boolean).sort(),
  });
});

export const POST = withDB(async (req) => {
  const { error } = await requireSession(ROLES);
  if (error) return error;

  const body = await req.json();
  const data = pickCandidateFields(body);
  if (!data.name?.trim() || !data.position?.trim()) {
    return NextResponse.json({ success: false, message: "Name and position are required" }, { status: 400 });
  }
  data.status = CANDIDATE_STATUSES.includes(body.status) ? body.status : "Applied";
  const candidate = await Interviewer.create(data);
  await cacheInvalidate("hr-admin");
  return NextResponse.json({ success: true, candidate }, { status: 201 });
});
