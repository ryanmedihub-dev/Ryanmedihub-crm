// HR: hiring (candidates), onboarding, joiners and exits. HR is shared by both books: no books filter.
import Employee from "@/models/Employee";
import Interviewer from "@/models/Interviewer";
import OfferLetter from "@/models/OfferLetter";
import Onboarding from "@/models/Onboarding";
import { documentProgress } from "@/constants/hrDocuments";
import { istDayBucket } from "@/lib/dates";
import { escapeRegex } from "@/lib/escapeRegex";
import { formatBucket, percentOf } from "@/lib/owner/format";
import { branchMatch } from "@/lib/owner/matches";
import { BRANCH_PROP, LIST_PROPS, PERIOD_PROPS } from "@/lib/owner/params";
import { employeeLookup } from "@/lib/owner/people";
import { joinersMatch } from "@/lib/owner/definitions";
import { bucketsOf, dateMatch, previousPeriod } from "@/lib/owner/periods";

export const CANDIDATE_STATUSES = ["Applied", "Interview Scheduled", "Selected", "Rejected", "On Hold"];
export const SOURCE_LABELS = { qr: "Walk-in (QR)", direct: "Applied directly" };
const SCORES = ["communication", "technicalKnowledge", "personality", "motivation", "stability"];
const ONBOARDING_LABELS = { DOCS_PENDING: "Documents pending", DOCS_SUBMITTED: "Documents submitted", EMPLOYEE_CREATED: "Employee created", OFFER_ISSUED: "Offer issued", CANCELLED: "Cancelled" };
const ifStatus = (s) => ({ $sum: { $cond: [{ $eq: ["$status", s] }, 1, 0] } });

// Candidates are counted on the day they were added (createdAt, IST). They have no branch.
function candidateMatch({ from, to, status, position, q }) {
  const m = { createdAt: dateMatch({ from, to }) };
  if (status) m.status = status;
  if (position) m.position = position;
  const text = String(q || "").trim().slice(0, 60);
  if (text) {
    const rx = { $regex: escapeRegex(text), $options: "i" };
    const digits = /^[\d\s+()-]+$/.test(text) ? text.replace(/\D/g, "") : "";
    m.$or = digits ? [{ phone: { $regex: digits } }] : [{ name: rx }, { position: rx }];
  }
  return m;
}

async function counts({ from, to, branch }) {
  const range = dateMatch({ from, to });
  const staff = { mergedInto: null, ...branchMatch(branch, "branch") };
  const [[c = {}], joined, exits, offers] = await Promise.all([
    Interviewer.aggregate([{ $match: { createdAt: range } }, { $group: { _id: null, candidates: { $sum: 1 }, scheduled: ifStatus("Interview Scheduled"), selected: ifStatus("Selected"), rejected: ifStatus("Rejected"), onHold: ifStatus("On Hold"), applied: ifStatus("Applied"), hired: { $sum: { $cond: [{ $and: [{ $eq: ["$status", "Selected"] }, { $gt: ["$hiredEmployeeId", null] }] }, 1, 0] } } } }]),
    Employee.countDocuments({ ...joinersMatch(from, to), ...branchMatch(branch, "branch") }),
    Employee.countDocuments({ ...staff, isactive: { $ne: true }, updatedAt: range }),
    OfferLetter.countDocuments({ issuedAt: range, ...branchMatch(branch, "snapshot.branch") }),
  ]);
  const candidates = c.candidates || 0, applied = c.applied || 0, selected = c.selected || 0;
  return {
    candidates, applied, scheduled: c.scheduled || 0, selected, rejected: c.rejected || 0, onHold: c.onHold || 0, hired: c.hired || 0,
    interviewed: candidates - applied, selectionRate: percentOf(selected, candidates - applied),
    joined, exits, offersIssued: offers,
  };
}

export async function hrKpis(p) {
  const prev = previousPeriod(p);
  const [now, before, active, pendingDocs] = await Promise.all([
    counts(p), counts({ ...p, ...prev }),
    Employee.countDocuments({ mergedInto: null, isactive: true, ...branchMatch(p.branch, "branch") }),
    Onboarding.countDocuments({ status: "DOCS_PENDING", ...branchMatch(p.branch, "details.branch") }),
  ]);
  return { ...now, active, pendingDocs, previous: before, previousPeriod: prev };
}

const GROUPS = { position: "$position", source: "$source", assignedHr: "$assignedHr", status: "$status", day: istDayBucket("$createdAt") };
export async function candidateGroups({ groupBy, ...p }) {
  const found = await Interviewer.aggregate([
    { $match: candidateMatch(p) },
    { $group: { _id: { $ifNull: [GROUPS[groupBy], null] }, count: { $sum: 1 }, selected: ifStatus("Selected"), rejected: ifStatus("Rejected") } },
    { $sort: { count: -1 } },
  ]);
  const row = (r, key, label) => ({ key, label, count: r?.count || 0, selected: r?.selected || 0, rejected: r?.rejected || 0 });
  if (groupBy === "day") {
    const by = new Map(found.map((r) => [r._id, r]));
    return bucketsOf(p, "day").map((d) => row(by.get(d), d, formatBucket(d)));
  }
  if (groupBy === "assignedHr") {
    const people = await employeeLookup(found.map((r) => r._id));
    return found.map((r) => row(r, r._id ? String(r._id) : "none", r._id ? people.of(r._id).name : "Not assigned"));
  }
  // Typed values: "qr." = "qr", "" = not recorded; same-key rows are merged.
  const merged = new Map();
  for (const r of found) {
    const text = String(r._id ?? "").trim().replace(/\.$/, "");
    const key = (groupBy === "source" ? text.toLowerCase() : text) || "none";
    const had = merged.get(key) || { count: 0, selected: 0, rejected: 0, text };
    merged.set(key, { ...had, count: had.count + r.count, selected: had.selected + r.selected, rejected: had.rejected + r.rejected });
  }
  const label = (key, text) => (key === "none" ? "Not recorded" : groupBy === "source" ? SOURCE_LABELS[key] || text : text);
  return [...merged].map(([key, r]) => row(r, key, label(key, r.text))).sort((a, b) => b.count - a.count);
}

export async function candidateRows({ page = 1, pageSize = 25, ...p }) {
  const match = candidateMatch(p);
  const [docs, total] = await Promise.all([
    Interviewer.find(match).sort({ createdAt: -1 }).skip((page - 1) * pageSize).limit(pageSize).lean(),
    Interviewer.countDocuments(match),
  ]);
  const people = await employeeLookup(docs.map((d) => d.assignedHr));
  return {
    rows: docs.map((d) => {
      const scores = SCORES.map((k) => d[k]).filter((v) => typeof v === "number" && v > 0);
      return {
        id: String(d._id), name: d.name || "", phone: d.phone || "", position: d.position || "", source: SOURCE_LABELS[d.source] || d.source || "", status: d.status,
        added: d.createdAt, interviewDate: d.interviewDate || null, score: scores.length ? Math.round((scores.reduce((s, v) => s + v, 0) / scores.length) * 10) / 10 : null,
        expectedSalary: d.expectedSalary || null, finalSalary: d.finalSalary || null, assignedHr: d.assignedHr ? people.of(d.assignedHr).name : "",
        hiredEmployeeId: d.hiredEmployeeId ? String(d.hiredEmployeeId) : null,
      };
    }),
    total,
  };
}

// stuck: not finished 7+ days after starting (the hr.onboardingStuck alert at its default setting).
export async function onboardingRows({ status, stuck }) {
  const filter = stuck ? { status: { $in: ["DOCS_PENDING", "DOCS_SUBMITTED"] }, createdAt: { $lt: new Date(Date.now() - 7 * 86_400_000) } } : status ? { status } : { status: { $ne: "CANCELLED" } };
  const [byStatus, docs] = await Promise.all([
    Onboarding.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    Onboarding.find(filter).sort({ updatedAt: -1 }).limit(500).select("details status documents tokenExpiresAt employee candidate docsCompletedAt createdAt").lean(),
  ]);
  return {
    byStatus: Object.keys(ONBOARDING_LABELS).map((s) => ({ key: s, label: ONBOARDING_LABELS[s], count: byStatus.find((r) => r._id === s)?.count || 0 })),
    rows: docs.map((o) => {
      const prog = documentProgress(o.documents || []);
      return {
        id: String(o._id), name: o.details?.name || "", designation: o.details?.designation || "", branch: o.details?.branch || "", status: o.status, statusLabel: ONBOARDING_LABELS[o.status],
        docsDone: prog.done, docsRequired: prog.required, docsRejected: prog.rejected, linkExpires: o.docsCompletedAt ? null : o.tokenExpiresAt || null,
        employeeId: o.employee ? String(o.employee) : null, candidateId: o.candidate ? String(o.candidate) : null, offerIssued: o.status === "OFFER_ISSUED", started: o.createdAt,
      };
    }),
  };
}

export async function joinerRows({ from, to, branch, page = 1, pageSize = 25 }) {
  const match = { ...joinersMatch(from, to), ...branchMatch(branch, "branch") };
  const [docs, total] = await Promise.all([
    Employee.find(match).sort({ dateOfJoining: -1 }).skip((page - 1) * pageSize).limit(pageSize).select("name employeeId role branch dateOfJoining salaryStructure.baseSalary documentsComplete offerLetterIssuedAt isactive").lean(),
    Employee.countDocuments(match),
  ]);
  return {
    rows: docs.map((e) => ({ id: String(e._id), name: e.name, code: e.employeeId || "", role: e.role || "", branch: e.branch || "", doj: e.dateOfJoining, baseSalary: e.salaryStructure?.baseSalary || 0, docsComplete: !!e.documentsComplete, offerLetterIssuedAt: e.offerLetterIssuedAt || null, active: !!e.isactive })),
    total,
  };
}

const schema = (properties, required = []) => ({ type: "object", properties, required, additionalProperties: false });
const CAND = { status: { type: "string", enum: CANDIDATE_STATUSES }, position: { type: "string" }, q: { type: "string" } };

export const HR_METRICS = [
  {
    id: "hr.kpis", department: "hr", title: "HR summary",
    description: "Candidates added in the period (by status today: applied, interview scheduled, selected, rejected, on hold; selection rate = selected ÷ candidates past 'Applied'; hired = selected and made an employee), joiners (date of joining in the period), exits (inactive staff last changed in the period: an approximation, there is no exit date), offer letters issued; active staff and onboardings waiting for documents now. Candidates have no branch: the branch applies to staff, offers and onboarding.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP }, ["from", "to"]), ai: true,
    run: hrKpis,
  },
  {
    id: "hr.byGroup", department: "hr", title: "Candidates split by",
    description: "Candidates added in the period split by position, source, HR person, status or day, with how many were selected / rejected.",
    params: schema({ ...PERIOD_PROPS, groupBy: { type: "string", enum: Object.keys(GROUPS) }, status: CAND.status }, ["from", "to", "groupBy"]), ai: true, maxRows: 400,
    run: async (p) => ({ rows: await candidateGroups(p) }),
  },
  {
    id: "hr.candidates", department: "hr", title: "Candidates",
    description: "Candidates added in the period: name, phone, position, source, status, interview date, average interview score (1–10), expected / final salary, HR person, employee record if hired.",
    params: schema({ ...PERIOD_PROPS, ...CAND, ...LIST_PROPS }, ["from", "to"]), ai: true, maxRows: 50,
    run: candidateRows,
  },
  {
    id: "hr.onboarding", department: "hr", title: "Onboarding",
    description: "Onboardings now, by status, and their rows: name, designation, branch, documents done / required, link expiry, employee created, offer issued.",
    params: schema({ status: { type: "string", enum: Object.keys(ONBOARDING_LABELS) }, stuck: { type: "boolean", description: "Only onboardings not finished 7+ days after starting" } }), ai: true, maxRows: 500,
    run: onboardingRows,
  },
  {
    id: "hr.joiners", department: "hr", title: "Joiners",
    description: "Staff whose date of joining is in the period: name, role, branch, joining date, base salary, documents complete, offer letter date.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP, ...LIST_PROPS }, ["from", "to"]), ai: true, maxRows: 50,
    run: joinerRows,
  },
];
