// Everything about one patient. Medical details and documents are only in patientFile() (the
// page); the metric, which the AI assistant can call, never returns them.
import mongoose from "mongoose";
import CollabCase from "@/models/CollabCase";
import Patient from "@/models/Patient";
import PatientAiReview from "@/models/PatientAiReview";
import Receivable from "@/models/Receivable";
import Transactions from "@/models/Transactions";
import { computeCaseBalance } from "@/lib/collabDerivation";
import { escapeRegex } from "@/lib/escapeRegex";
import { normalizePhone } from "@/lib/phone";
import { buildReceivableAggregationStages } from "@/lib/receivableAggregation";
import { PRP_LABELS, STATUS_LABELS } from "@/lib/owner/definitions";
import { revenueTxnMatch, withBooks } from "@/lib/owner/matches";
import { ROW_FIELDS, salesRows } from "@/lib/owner/metrics/sales";
import { PATIENT_FIELDS, patientRows } from "@/lib/owner/metrics/patients";
import { OwnerParamError } from "@/lib/owner/params";
import { employeeLookup } from "@/lib/owner/people";

const TEAM = [["doctor", "Doctor"], ["seniorTech", "Senior technician"], ["implanterRight", "Implanter (right)"], ["implanterLeft", "Implanter (left)"], ["graftingPerson", "Grafting"], ["helper", "Helper"]];
const NOT_FOUND = "No patient with this id";

function timeline(p, payments, people) {
  const c = p.counselling || {}, s = p.surgery || {}, a = p.afterSurgery || {};
  const add = [];
  const on = (date, kind, title, detail = "") => date && add.push({ date, kind, title, detail });
  on(p.createdAt, "added", "Added to the system", p.createdBy?.name ? `by ${p.createdBy.name}` : "");
  on(p.personal?.visitDate, "visit", "Visit date", p.personal?.purpose || "");
  const said = [c.techniqueSuggested, c.graftsSuggested && `${c.graftsSuggested} grafts`, c.finlpackage && `package ₹${c.finlpackage.toLocaleString("en-IN")}`, c.readyForSurgery && "ready for surgery"].filter(Boolean);
  // Counselling has no date of its own: it is shown on the visit date.
  if (c.counsellor) on(p.personal?.visitDate || p.createdAt, "counselling", `Counselled by ${people.of(c.counsellor).name}`, said.join(" · "));
  for (const t of payments) on(t.date, "payment", `Paid ₹${t.amount.toLocaleString("en-IN")}`, [t.procedure, t.method].filter(Boolean).join(" · "));
  on(s.surgeryDate, "surgery", "Surgery", [s.technique, s.graftsImplanted && `${s.graftsImplanted} grafts`, s.location].filter(Boolean).join(" · "));
  on(a.headwashDate, "followup", "Head wash");
  on(a.bandageRemovalDate, "followup", "Bandage removal");
  for (const x of a.prp || []) on(x.date, "followup", `${PRP_LABELS[x.type] || x.type || "PRP"} session${x.prpNumber ? ` ${x.prpNumber}` : ""}`);
  return add.sort((x, y) => new Date(x.date) - new Date(y.date)); // stable: same-day items keep this order
}

async function load(id, ctx) {
  const p = await Patient.findById(id).lean();
  if (!p) throw new OwnerParamError(NOT_FOUND, 404);
  const booked = { ...revenueTxnMatch(), patient: p._id };
  const teamIds = TEAM.flatMap(([k]) => p.surgery?.[k] || []);

  const [entries, allPayments, receivables, review, collab, people, [summary]] = await Promise.all([
    Transactions.find(withBooks(ctx.entity, booked, "branch", "Transactions")).select(ROW_FIELDS).sort({ date: -1, _id: -1 }).lean(),
    Transactions.countDocuments(booked),
    Receivable.aggregate([
      { $match: withBooks(ctx.entity, { isCancelled: { $ne: true }, $or: [{ "payer.kind": "PATIENT", "payer.refId": p._id }, { relatedPatient: p._id }] }, "branch", "Receivable") },
      ...buildReceivableAggregationStages(Transactions.collection.name),
      { $match: { pending: { $gt: 0 } } },
      { $sort: { createdAt: 1 } },
    ]),
    PatientAiReview.findOne({ patient: p._id, status: "done" }).select("rating verdict summary issues reviewedAt").lean(),
    // Partner-city cases are in Ryan's books only.
    ctx.entity === "LADOLCE" ? null : CollabCase.findOne({ patient: p._id, status: { $ne: "CANCELLED" } }).sort({ createdAt: -1 }).lean(),
    employeeLookup([p.personal?.reference, p.counselling?.counsellor, ...teamIds, ...(p.incentives || []).map((i) => i.employee)]),
    patientRows([p]),
  ]);
  const payments = await salesRows(entries);
  const balance = collab && (await computeCaseBalance(collab._id));
  const person = (id) => { const e = people.of(id); return e && { id: e.id, name: e.name }; };
  const c = p.counselling || {}, s = p.surgery || {};

  const base = {
    patient: {
      ...summary, agent: person(p.personal?.reference), counsellor: person(c.counsellor),
      address: p.personal?.address || "", purpose: p.personal?.purpose || "", remarks: p.personal?.remarks || "", packageQuoted: p.personal?.packageQuoted ?? null,
    },
    timeline: timeline(p, payments, people),
    money: {
      package: summary.package, discount: summary.discount, received: summary.received, pending: summary.pending,
      payments, hiddenPayments: allPayments - entries.length,
      receivables: receivables.map((r) => ({ id: String(r._id), purpose: r.purpose, remarks: r.remarks || "", total: r.totalAmount, received: r.received, pending: r.pending, dueDate: r.dueDate || null, createdAt: r.createdAt, status: r.status })),
      incentives: (p.incentives || []).filter((i) => !i.isCancelled).map((i) => ({ employee: person(i.employee), purpose: i.purpose, role: i.role || "", amount: i.amount, date: i.date })),
    },
    counselling: {
      hairLossType: c.hairlossType, area: c.areaofConcern, reason: c.hairlossreason, duration: c.hairlossduration, technique: c.techniqueSuggested, grafts: c.graftsSuggested,
      finalPackage: c.finlpackage, readyForSurgery: !!c.readyForSurgery, medicines: c.medicines || [], benefits: c.additionalbenefits || [], notes: c.notes || "",
    },
    surgery: {
      date: s.surgeryDate || null, location: s.location || "", ot: s.OT ?? null, technique: s.technique || "", graftsNeeded: s.graftsneed ?? null, graftsImplanted: s.graftsImplanted ?? null, donorCondition: s.donorCondition || "",
      team: TEAM.map(([k, label]) => ({ role: label, people: (s[k] || []).map(person).filter(Boolean) })).filter((t) => t.people.length),
    },
    aftercare: {
      headwash: p.afterSurgery?.headwashDate || null, bandageRemoval: p.afterSurgery?.bandageRemovalDate || null,
      sessions: (p.afterSurgery?.prp || []).map((x) => ({ number: x.prpNumber ?? null, type: PRP_LABELS[x.type] || x.type || "PRP", date: x.date || null })),
    },
    collab: collab && {
      clinic: collab.clinic, procedure: collab.procedure, package: collab.packageAmount, clinicShare: collab.clinicShare, status: collab.status,
      collected: balance.totalCollected, discount: balance.totalDiscount,
    },
  };
  return { base, p, review };
}

// The journey and money of a patient another page talks about (a campaign lead). null: no such patient.
export const patientJourney = async (id, ctx) => { const { base } = await load(id, ctx); return { timeline: base.timeline, patient: base.patient }; };

// The patient page.
export async function patientFile(id, ctx) {
  if (!mongoose.isValidObjectId(id)) throw new OwnerParamError(NOT_FOUND, 404);
  const { base, p, review } = await load(id, ctx);
  const m = p.medical || {}, d = p.documents || {};
  return {
    ...base,
    medical: { allergies: m.allergies, history: m.medicalHistory, bloodGroup: m.bloodGroup, sugar: m.sugar, bp: m.bp, pulse: m.pulse, weight: m.weight, hiv: m.hiv, hcv: m.hcv },
    documents: { images: d.images || [], consentForm: d.consentForm || [], surgeryForm: d.suregeryForm || [], consultForm: d.consultForm || [] },
    review: review && { rating: review.rating, verdict: review.verdict, summary: review.summary, issues: review.issues || [], reviewedAt: review.reviewedAt },
    editors: (p.editors || []).map((e) => ({ name: e.name || e.email || "", date: e.date })).reverse(),
  };
}

export const PATIENT_DETAIL_METRICS = [
  {
    id: "patients.details",
    department: "patients",
    title: "One patient's file",
    description: "One patient by id, phone or name: status, agent, counsellor, journey with dates, package, payments, dues, counselling and surgery. Medical details and documents are not included. If a name matches several patients, returns `candidates` to choose from.",
    params: { type: "object", properties: { id: { type: "string" }, phone: { type: "string" }, name: { type: "string" } }, required: [], additionalProperties: false },
    ai: true,
    run: async ({ id, phone, name }, ctx) => {
      if (!id && !phone && !name) throw new OwnerParamError("Give an id, a phone number or a name");
      if (id) {
        if (!mongoose.isValidObjectId(id)) throw new OwnerParamError(NOT_FOUND, 404);
        return (await load(id, ctx)).base;
      }
      const rx = { $regex: escapeRegex(String(name || "").trim()), $options: "i" };
      const found = await Patient.find(phone ? { "personal.phoneNormalized": normalizePhone(phone) } : { "personal.name": rx })
        .select(PATIENT_FIELDS).sort({ "personal.visitDate": -1 }).limit(10).lean();
      if (found.length === 1) return (await load(found[0]._id, ctx)).base;
      return {
        candidates: (await patientRows(found)).map((r) => ({ id: r.id, name: r.name, phone: r.phone, branch: r.branch, status: STATUS_LABELS[r.status] || r.status, visitDate: r.visitDate })),
        message: found.length ? "Several patients match; ask which one" : "No patient found",
      };
    },
  },
];
