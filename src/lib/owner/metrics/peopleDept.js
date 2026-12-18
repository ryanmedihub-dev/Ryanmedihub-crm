// HR & People department pages (v2 part 11): overview, hiring board, one candidate, exits.
// HR is shared by both books (no books filter), as in metrics/hr.js.
import Employee from "@/models/Employee";
import Interviewer from "@/models/Interviewer";
import Onboarding from "@/models/Onboarding";
import { documentProgress } from "@/constants/hrDocuments";
import { todayISTKey } from "@/lib/dates";
import { escapeRegex } from "@/lib/escapeRegex";
import { DIRECT_CLINIC_EMPLOYEE_IDS, ROLE_GROUPS, joinersMatch, roleGroupOf } from "@/lib/owner/definitions";
import { branchMatch } from "@/lib/owner/matches";
import { SOURCE_LABELS, hrKpis } from "@/lib/owner/metrics/hr";
import { objectId } from "@/lib/owner/metrics/marketing";
import { TEAM_METRICS } from "@/lib/owner/metrics/team";
import { BRANCH_PROP, LIST_PROPS, OwnerParamError, PERIOD_PROPS } from "@/lib/owner/params";
import { employeeLookup } from "@/lib/owner/people";
import { addDays, dateMatch } from "@/lib/owner/periods";

const schema = (properties, required = []) => ({ type: "object", properties, required, additionalProperties: false });
const team = (id) => TEAM_METRICS.find((m) => m.id === id).run;
const SCORES = [["communication", "Communication"], ["technicalKnowledge", "Technical knowledge"], ["personality", "Personality"], ["motivation", "Motivation"], ["stability", "Stability"]];
const IN_PROCESS = ["Applied", "Interview Scheduled", "On Hold"];
const avgScore = (d) => { const s = SCORES.map(([k]) => d[k]).filter((v) => typeof v === "number" && v > 0); return s.length ? Math.round((s.reduce((a, b) => a + b, 0) / s.length) * 10) / 10 : null; };
const lastMonth = () => { const [y, m] = todayISTKey().split("-").map(Number); return m === 1 ? { year: y - 1, month: 12 } : { year: y, month: m - 1 }; };

async function overview(p, ctx) {
  const prev = lastMonth();
  const [kpis, head, pay, inProcess] = await Promise.all([
    hrKpis(p),
    team("team.headcount")({ branch: p.branch }, ctx),
    team("team.payroll")({ ...prev, branch: p.branch, purpose: "SALARY", pageSize: 1 }, ctx),
    Interviewer.countDocuments({ status: { $in: IN_PROCESS } }),
  ]);
  return {
    ...kpis, headcount: head, inProcess,
    salary: { month: prev.month, year: prev.year, pending: pay.totals.salary.pending, raised: pay.totals.salary.raised, notRaised: pay.totals.notRaised },
  };
}

// The hiring board: candidates added in the period by status today. Joined = Selected and made an
// employee, so Selected + Joined = hr.byGroup's Selected.
export const BOARD = [["Applied", "Applied"], ["Interview Scheduled", "Interview scheduled"], ["Selected", "Selected"], ["Rejected", "Rejected"], ["On Hold", "On hold"], ["Joined", "Joined"]];
const columnOf = { $cond: [{ $and: [{ $eq: ["$status", "Selected"] }, { $gt: ["$hiredEmployeeId", null] }] }, "Joined", "$status"] };
async function pipeline({ from, to, position, q, cards = 30 }) {
  const match = { createdAt: dateMatch({ from, to }), ...(position && { position }) };
  const text = String(q || "").trim().slice(0, 60);
  if (text) match.name = { $regex: escapeRegex(text), $options: "i" };
  const found = await Interviewer.aggregate([
    { $match: match }, { $addFields: { column: columnOf } }, { $sort: { createdAt: -1 } },
    { $group: { _id: "$column", count: { $sum: 1 }, cards: { $push: { id: "$_id", name: "$name", position: "$position", added: "$createdAt", interviewDate: "$interviewDate", assignedHr: "$assignedHr", hired: "$hiredEmployeeId", communication: "$communication", technicalKnowledge: "$technicalKnowledge", personality: "$personality", motivation: "$motivation", stability: "$stability" } } } },
    { $project: { count: 1, cards: { $slice: ["$cards", cards] } } },
  ]);
  const people = await employeeLookup(found.flatMap((c) => c.cards.map((x) => x.assignedHr)));
  const by = new Map(found.map((c) => [c._id, c]));
  return {
    columns: BOARD.map(([key, label]) => ({
      key, label, count: by.get(key)?.count || 0,
      cards: (by.get(key)?.cards || []).map((c) => ({ id: String(c.id), name: c.name || "", position: c.position || "", added: c.added, interviewDate: c.interviewDate || null, score: avgScore(c), assignedHr: c.assignedHr ? people.of(c.assignedHr).name : "", hiredEmployeeId: c.hired ? String(c.hired) : null })),
    })),
    other: found.filter((c) => !BOARD.some(([k]) => k === c._id)).reduce((s, c) => s + c.count, 0),
  };
}

async function candidateDetail({ id }) {
  const d = await Interviewer.findById(objectId(id, "id")).lean();
  if (!d) throw new OwnerParamError("Candidate not found", 404);
  const [people, onboarding, hired] = await Promise.all([
    employeeLookup([d.assignedHr]),
    Onboarding.findOne({ candidate: d._id }).sort({ createdAt: -1 }).select("status documents tokenExpiresAt docsCompletedAt createdAt employee").lean(),
    d.hiredEmployeeId ? Employee.findById(d.hiredEmployeeId).select("name employeeId role branch isactive dateOfJoining").lean() : null,
  ]);
  return {
    id: String(d._id), name: d.name || "", phone: d.phone || "", email: d.email || "", address: d.address || "", position: d.position || "", status: d.status,
    source: SOURCE_LABELS[d.source] || d.source || "", added: d.createdAt, date: d.date || null, interviewDate: d.interviewDate || null,
    assignedHr: d.assignedHr ? people.of(d.assignedHr).name : "",
    experience: { type: d.experienceType || "", years: d.yearsOfExperience ?? null, previousCompany: d.previousCompany || "", previousPosition: d.previousPosition || "", previousCompanyContact: d.previousCompanyContact || "", reasonForLeaving: d.reasonForLeaving || "", reference: d.reference || "" },
    salary: { previous: d.previousSalary ?? null, expected: d.expectedSalary ?? null, final: d.finalSalary ?? null },
    scores: SCORES.map(([key, label]) => ({ key, label, value: typeof d[key] === "number" && d[key] > 0 ? d[key] : null })), average: avgScore(d),
    hrComments: d.hrComments || "", finalReference: d.finalReference || "", finalRemarks: d.finalRemarks || "",
    onboarding: onboarding ? {
      id: String(onboarding._id), status: onboarding.status, started: onboarding.createdAt, linkExpires: onboarding.docsCompletedAt ? null : onboarding.tokenExpiresAt || null, progress: documentProgress(onboarding.documents || []),
      documents: (onboarding.documents || []).map((x) => ({ key: x.key, label: x.label || x.key, required: !!x.required, status: x.status, rejectReason: x.rejectReason || "", files: (x.files || []).map((f) => ({ url: f.url, name: f.fileName || "File" })) })),
    } : null,
    hired: hired ? { id: String(hired._id), name: hired.name, employeeId: hired.employeeId || "", role: hired.role || "", branch: hired.branch || "", active: !!hired.isactive, doj: hired.dateOfJoining || null } : null,
  };
}

// Exits: inactive staff whose record last changed in the period (there is no exit date: the hr.kpis approximation).
const exitMatch = ({ from, to, branch }) => ({ mergedInto: null, _id: { $nin: DIRECT_CLINIC_EMPLOYEE_IDS }, isactive: { $ne: true }, updatedAt: dateMatch({ from, to }), ...branchMatch(branch, "branch") });
async function exits({ from, to, branch, page = 1, pageSize = 25 }) {
  const match = exitMatch({ from, to, branch });
  const start = `${addDays(`${to.slice(0, 7)}-01`, -340).slice(0, 7)}-01`; // 12 months up to `to`
  const months = Array.from({ length: 12 }, (_, i) => { const d = new Date(`${start}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + i); return d.toISOString().slice(0, 7); });
  const end = addDays(`${months[11]}-01`, 40).slice(0, 7);
  const [docs, total, joinedBy, leftBy] = await Promise.all([
    Employee.find(match).sort({ updatedAt: -1 }).skip((page - 1) * pageSize).limit(pageSize).select("name employeeId role branch dateOfJoining updatedAt salaryStructure.baseSalary").lean(),
    Employee.countDocuments(match),
    Employee.aggregate([{ $match: { ...joinersMatch(`${months[0]}-01`, addDays(`${end}-01`, -1)), ...branchMatch(branch, "branch") } }, { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$dateOfJoining", timezone: "Asia/Kolkata" } }, n: { $sum: 1 } } }]),
    Employee.aggregate([{ $match: exitMatch({ from: `${months[0]}-01`, to: addDays(`${end}-01`, -1), branch }) }, { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$updatedAt", timezone: "Asia/Kolkata" } }, n: { $sum: 1 } } }]),
  ]);
  const j = new Map(joinedBy.map((r) => [r._id, r.n])), l = new Map(leftBy.map((r) => [r._id, r.n]));
  return {
    rows: docs.map((e) => ({ id: String(e._id), name: e.name, code: e.employeeId || "", role: e.role || "", group: ROLE_GROUPS.find((g) => g.id === roleGroupOf(e.role))?.label || "", branch: e.branch || "", doj: e.dateOfJoining || null, lastChanged: e.updatedAt, baseSalary: e.salaryStructure?.baseSalary || 0 })),
    total,
    trend: months.map((m) => ({ bucket: m, joined: j.get(m) || 0, left: l.get(m) || 0 })),
  };
}

export const PEOPLE_DEPT_METRICS = [
  {
    id: "hr.overview", department: "hr", title: "HR overview",
    description: "HR summary (hr.kpis), staff now by role group and branch (team.headcount), candidates still in process now (applied, interview scheduled, on hold: open positions being filled), and last month's salary raised / pending / not raised.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP }, ["from", "to"]), ai: false,
    run: overview,
  },
  {
    id: "hr.pipeline", department: "hr", title: "Hiring board",
    description: "Candidates added in the period in columns by their status today: Applied, Interview scheduled, Selected (not yet an employee), Rejected, On hold, Joined (selected and made an employee). Count per column and the newest cards (name, position, interview date, average score, HR person).",
    params: schema({ ...PERIOD_PROPS, position: { type: "string" }, q: { type: "string" }, cards: { type: "integer", minimum: 1, maximum: 100 } }, ["from", "to"]), ai: true,
    run: pipeline,
  },
  {
    id: "hr.candidateDetail", department: "hr", title: "One candidate",
    description: "One candidate: contact, position, source, status, interview date and scores (1–10 each, one interview round is recorded), experience, salary previous / expected / final, HR person and comments, onboarding documents, and the employee record if hired.",
    params: schema({ id: { type: "string" } }, ["id"]), ai: true,
    run: candidateDetail,
  },
  {
    id: "hr.exits", department: "hr", title: "Exits",
    description: "Staff who left in the period: inactive staff whose record last changed in the period (there is no exit date, so this is an approximation), with joiners and exits per month for the 12 months up to the period end.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP, ...LIST_PROPS }, ["from", "to"]), ai: true, maxRows: 50,
    run: exits,
  },
];
