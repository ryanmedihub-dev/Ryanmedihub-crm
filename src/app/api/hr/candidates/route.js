import { NextResponse } from "next/server";
import mongoose from "mongoose";
import connectDB from "@/lib/db";
import Interviewer from "@/models/Interviewer";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
<<<<<<< HEAD
import { validatePublicAssignedHr } from "@/lib/hrValidation";
import {
  parsePaginationParams,
  buildCandidateQuery,
  buildCandidateSort,
  calculatePaginationMeta,
} from "@/lib/hrPagination";
=======
import { escapeRegex } from "@/lib/escapeRegex";
>>>>>>> redesign/graphite-theme

const ALLOWED_HR_ROLES = ["hr", "super-admin", "admin", "owner"];

function withCORS(response) {
  response.headers.set("Access-Control-Allow-Origin", "*");
  response.headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  response.headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
  return response;
}

export async function OPTIONS() {
  return withCORS(new NextResponse(null, { status: 204 }));
}

export async function GET(req) {
  // Candidate data (PII, phone, resume, evaluation) requires HR or admin authentication
  const session = await getServerSession(authOptions);
  if (!session?.user || !ALLOWED_HR_ROLES.includes(session.user.role)) {
    return withCORS(
      NextResponse.json({ success: false, message: "Unauthorized. HR access required." }, { status: 403 })
    );
  }

  try {
    await connectDB();

    const { searchParams } = new URL(req.url);
    const query = buildCandidateQuery(searchParams);
    const sort  = buildCandidateSort(searchParams);
    const { page, limit, skip } = parsePaginationParams(searchParams);

    const [candidates, total] = await Promise.all([
      Interviewer.find(query)
        .populate("assignedHr", "name")
        .sort(sort)
        .skip(skip)
        .limit(limit),
      Interviewer.countDocuments(query),
    ]);

<<<<<<< HEAD
    const { totalPages } = calculatePaginationMeta(total, limit, page);
=======
    if (status)   query.status   = status;
    if (source)   query.source   = source;
    if (position) query.position = { $regex: escapeRegex(position), $options: "i" };

    if (from || to) {
      query.createdAt = {};
      if (from) query.createdAt.$gte = new Date(from);
      if (to) {
        const toDate = new Date(to);
        toDate.setHours(23, 59, 59, 999);
        query.createdAt.$lte = toDate;
      }
    }

    if (search) {
      query.$or = [
        { name:  { $regex: escapeRegex(search), $options: "i" } },
        { email: { $regex: escapeRegex(search), $options: "i" } },
        { phone: { $regex: escapeRegex(search), $options: "i" } },
      ];
    }

    const experienceType = searchParams.get("experienceType");
    if (experienceType) query.experienceType = experienceType;
    if (search) query.$or.push({ position: { $regex: escapeRegex(search), $options: "i" } });

    // ?page= → one page plus the counts the HR screens show (10k+ candidates never go to the browser).
    // Without it the full list is returned as before (exports, older callers).
    if (searchParams.has("page")) {
      const limit = Math.min(200, Math.max(1, parseInt(searchParams.get("limit") || "25", 10)));
      const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));

      // Filters used by the All candidates screen (applied on the server, not in the browser).
      if (search) query.$or.push({ previousCompany: { $regex: escapeRegex(search), $options: "i" } });
      const assignedHr = searchParams.get("assignedHr");
      if (assignedHr === "unassigned") query.assignedHr = null;
      else if (assignedHr && mongoose.Types.ObjectId.isValid(assignedHr)) query.assignedHr = new mongoose.Types.ObjectId(assignedHr);
      const interviewFrom = searchParams.get("interviewFrom");
      const interviewTo = searchParams.get("interviewTo");
      if (interviewFrom || interviewTo) {
        query.interviewDate = {};
        if (interviewFrom) query.interviewDate.$gte = new Date(interviewFrom);
        if (interviewTo) query.interviewDate.$lte = new Date(interviewTo);
      }
      const salaryMin = searchParams.get("salaryMin");
      const salaryMax = searchParams.get("salaryMax");
      if (salaryMin || salaryMax) {
        query.expectedSalary = {};
        if (salaryMin) query.expectedSalary.$gte = Number(salaryMin);
        if (salaryMax) query.expectedSalary.$lte = Number(salaryMax);
      }
      const minRating = Number(searchParams.get("minRating")) || 0;
      const sortBy = searchParams.get("sortBy") || "newest";
      const SORTS = {
        newest: { createdAt: -1 }, oldest: { createdAt: 1 }, name: { name: 1 },
        salary_asc: { expectedSalary: 1 }, salary_desc: { expectedSalary: -1 },
        rating: { _avgRating: -1, createdAt: -1 }, interview_asc: { interviewDate: 1 },
      };
      const needRating = minRating > 0 || sortBy === "rating";
      // Same rule as the screen's avgRating(): mean of the five scores that are set (> 0).
      const ratingStages = needRating
        ? [{ $addFields: { _avgRating: { $avg: { $filter: {
            input: ["$communication", "$technicalKnowledge", "$personality", "$motivation", "$stability"],
            cond: { $gt: ["$$this", 0] },
          } } } } }, ...(minRating > 0 ? [{ $match: { _avgRating: { $gte: minRating } } }] : [])]
        : [];

      const { status: _ignored, ...countQuery } = query; // status tabs count across every status
      const [listFacet, facet] = await Promise.all([
        Interviewer.aggregate([
          { $match: query },
          ...ratingStages,
          { $facet: {
            rows: [{ $sort: SORTS[sortBy] || SORTS.newest }, { $skip: (page - 1) * limit }, { $limit: limit }, { $project: { _avgRating: 0 } }],
            total: [{ $count: "n" }],
            byStatus: [{ $group: { _id: "$status", n: { $sum: 1 } } }],
          } },
        ]).collation({ locale: "en", strength: 2 }),
        Interviewer.aggregate([
          { $match: countQuery },
          ...ratingStages,
          {
            $facet: {
              byStatus: [{ $group: { _id: "$status", n: { $sum: 1 } } }],
              freshers: [{ $match: { experienceType: "Fresher" } }, { $count: "n" }],
              positions: [{ $group: { _id: "$position" } }],
              sources: [{ $group: { _id: "$source" } }],
            },
          },
        ]),
      ]);
      const l0 = listFacet[0] || {};
      const candidates = await Interviewer.populate(l0.rows || [], { path: "assignedHr", select: "name" });
      const total = l0.total?.[0]?.n || 0;
      const f0 = facet[0] || {};
      const byStatus = Object.fromEntries((f0.byStatus || []).map((s) => [s._id || "", s.n]));
      return withCORS(NextResponse.json({
        success: true,
        candidates,
        total,
        page,
        limit,
        // status split of the filtered set (the screen's KPI strip)
        filteredByStatus: Object.fromEntries((l0.byStatus || []).map((s) => [s._id || "", s.n])),
        counts: { all: Object.values(byStatus).reduce((a, b) => a + b, 0), byStatus, freshers: f0.freshers?.[0]?.n || 0 },
        positions: (f0.positions || []).map((p) => p._id).filter(Boolean).sort(),
        sources: (f0.sources || []).map((p) => p._id).filter(Boolean).sort(),
      }));
    }

    const candidates = await Interviewer.find(query)
      .populate("assignedHr", "name")
      .sort({ createdAt: -1 })
      .lean();
>>>>>>> redesign/graphite-theme

    return withCORS(
      NextResponse.json({ success: true, candidates, total, page, limit, totalPages })
    );
  } catch (err) {
    console.error("Candidates GET error:", err);
    return withCORS(
      NextResponse.json({ success: false, message: "Internal server error" }, { status: 500 })
    );
  }
}

export async function POST(req) {
  try {
    await connectDB();

    const body = await req.json();

    if (Array.isArray(body)) {
      // Bulk import must be strictly authorized
      const session = await getServerSession(authOptions);
      if (!session?.user || !ALLOWED_HR_ROLES.includes(session.user.role)) {
        return withCORS(
          NextResponse.json({ success: false, message: "Unauthorized. HR access required for bulk upload." }, { status: 403 })
        );
      }

      if (body.length === 0) {
        return withCORS(
          NextResponse.json({ success: false, message: "Array is empty" }, { status: 400 })
        );
      }

      if (body.length > 2000) {
        return withCORS(
          NextResponse.json(
            { success: false, message: "Maximum 2000 candidates per request" },
            { status: 400 }
          )
        );
      }

      const invalid = body
        .map((item, i) => (!item.name || !item.position ? i : null))
        .filter((i) => i !== null);

      if (invalid.length > 0) {
        return withCORS(
          NextResponse.json(
            {
              success: false,
              message: `Missing name or position at indices: ${invalid.slice(0, 10).join(", ")}${invalid.length > 10 ? "…" : ""}`,
            },
            { status: 400 }
          )
        );
      }

      const CHUNK_SIZE = 200;
      let inserted = 0;
      const errors = [];

      for (let i = 0; i < body.length; i += CHUNK_SIZE) {
        const chunk = body.slice(i, i + CHUNK_SIZE);
        try {
          const result = await Interviewer.insertMany(chunk, { ordered: false });
          inserted += result.length;
        } catch (err) {
          inserted += err.insertedDocs?.length ?? 0;
          err.writeErrors?.forEach((e) =>
            errors.push({ index: i + e.index, message: e.errmsg })
          );
        }
      }

      return withCORS(
        NextResponse.json(
          {
            success: true,
            inserted,
            skipped: body.length - inserted,
            ...(errors.length > 0 && { errors: errors.slice(0, 20) }),
          },
          { status: 201 }
        )
      );
    }

    // Single candidate submission
    if (!body.name || !body.position) {
      return withCORS(
        NextResponse.json(
          { success: false, message: "Name and position are required" },
          { status: 400 }
        )
      );
    }

    const session = await getServerSession(authOptions);
    const isAuthenticatedHR = session?.user && ALLOWED_HR_ROLES.includes(session.user.role);

    // Unauthenticated applicants cannot set internal HR statuses or evaluations.
    // They may supply assignedHr as a referring HR employee only if that employee
    // is confirmed against the Employee collection as an authorized, active HR reference
    // (or the legitimate 'Other' record). Arbitrary employee IDs, non-HR employees,
    // inactive HRs, or malformed values are safely stripped.
    if (!isAuthenticatedHR) {
      body.status = "Applied";
      delete body.interviewerFeedback;

      if (body.assignedHr) {
        const isValid = await validatePublicAssignedHr(body.assignedHr);
        if (!isValid) {
          delete body.assignedHr;
        }
      }
    } else {
      const VALID_STATUSES = ["Applied", "Interview Scheduled", "Selected", "Rejected", "On Hold"];
      if (body.status && !VALID_STATUSES.includes(body.status)) {
        body.status = "Applied";
      }
    }

    const candidate = await Interviewer.create(body);
    return withCORS(
      NextResponse.json({ success: true, candidate }, { status: 201 })
    );

  } catch (err) {
    console.error("Candidates POST error:", err);
    return withCORS(
      NextResponse.json({ success: false, message: "Internal server error" }, { status: 500 })
    );
  }
}