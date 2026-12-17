// Surgery downloads: the same rows as its pages. Surgeries done are the "surgery.list" dataset.
import { prpSessionRows } from "@/lib/owner/metrics/surgery";
import { aftercareRows, qualityRows, scheduleRows, teamAll, waitingRows } from "@/lib/owner/metrics/surgeryDept";
import { SLOTS } from "@/lib/owner/metrics/team";

const n = (key, label, type = "number") => ({ key, label, type });
const t = (key, label) => ({ key, label });
const int = (v) => (v === undefined || v === "" || Number.isNaN(Number(v)) ? undefined : Number(v));
const WHO = [t("name", "Patient"), t("phone", "Phone"), t("branch", "Branch")];
const TEAM = SLOTS.map(([key, label]) => t(key, label));
const KIND = { surgery: "Waiting", operated: "Likely operated", sessions: "PRP / GFC only" };
const STATE = { scheduled: "Scheduled", today: "Today", done: "Done" };

export const SURGERY_DEPT_DATASETS = [
  {
    id: "surgery.schedule", department: "surgery", title: "OT schedule",
    description: "Every surgery dated in the period, past and future, with the OT team.",
    filters: ["period:surgery date", "branch", "location", "ot", "doctorId", "state", "q"],
    columns: [n("date", "Surgery date", "date"), t("state", "Status"), ...WHO, t("place", "Location"), n("ot", "OT"), t("technique", "Technique"), n("graftsNeeded", "Grafts needed"), n("graftsImplanted", "Grafts implanted"), ...TEAM, n("received", "Received", "money"), n("pending", "Pending", "money")],
    maxRows: 50_000,
    query: async ({ from, to, branch, location, ot, doctorId, state, q }, ctx) => (await scheduleRows({ from, to, branch, location, ot: int(ot), doctorId, state, q }, ctx)).rows.map((r) => ({ ...r, state: STATE[r.state] })),
  },
  {
    id: "surgery.waiting", department: "surgery", title: "Waiting for a date, with reasons",
    description: "Paid patients with no surgery date, as of now, and whether they were probably operated.",
    filters: ["branch", "kind", "bucket", "status", "counsellorId", "olderThan", "q"],
    columns: [...WHO, t("statusLabel", "Status"), t("kindLabel", "Note"), t("techniqueSuggested", "Technique suggested"), n("sessions", "PRP / GFC sessions"), n("package", "Package", "money"), n("received", "Received", "money"), n("pending", "Pending", "money"),
      n("lastPaymentDate", "Last payment", "date"), n("daysSincePayment", "Days since last payment"), t("counsellor", "Counsellor"), t("agent", "Agent")],
    maxRows: 50_000,
    query: async ({ branch, kind, bucket, status, counsellorId, olderThan, q }, ctx) => (await waitingRows({ branch, kind, bucket, status, counsellorId, olderThan: int(olderThan), q }, ctx)).rows.map((r) => ({ ...r, kindLabel: KIND[r.kind] })),
  },
  {
    id: "surgery.team", department: "surgery", title: "Surgical team",
    description: "One row per person with their surgeries by slot in the period. The branch filter is the patient's branch.",
    filters: ["period:surgery date", "branch (patient's)"],
    columns: [t("name", "Name"), t("employeeId", "Employee ID"), t("role", "Role"), t("branch", "Branch"), t("state", "Status"), n("surgeries", "Surgeries"), ...SLOTS.map(([key, label]) => n(key, label)), n("grafts", "Grafts in their surgeries"), n("last", "Last surgery", "date")],
    maxRows: 10_000,
    query: async ({ from, to, branch }, ctx) => (await teamAll({ from, to, branch }, ctx)).map((r) => ({ ...r, state: r.active ? "Active" : "Left" })),
  },
  {
    id: "surgery.sessions", department: "surgery", title: "PRP and GFC session list",
    description: "PRP, GFC and other sessions in the period, paid and unpaid.",
    filters: ["period", "branch", "type", "status"],
    columns: [n("date", "Date", "date"), ...WHO, t("typeLabel", "Type"), n("number", "Session no."), t("status", "Paid or unpaid"), n("amount", "Amount", "money"), t("method", "Method")],
    maxRows: 50_000,
    query: ({ from, to, branch, type, status }, ctx) => prpSessionRows({ from, to, branch, type: type || "all", status: status || "all" }, ctx),
  },
  {
    id: "surgery.aftercare", department: "surgery", title: "Aftercare recorded",
    description: "As of now: past surgeries with their last PRP / GFC session, head wash and bandage removal.",
    filters: ["branch", "view", "q"],
    columns: [...WHO, n("date", "Surgery date", "date"), n("daysSince", "Days since surgery"), t("doctor", "Doctor"), t("technique", "Technique"), n("lastSession", "Last session", "date"), n("headwash", "Head wash", "date"), n("bandage", "Bandage removal", "date")],
    maxRows: 50_000,
    query: async ({ branch, view, q }, ctx) => (await aftercareRows({ branch, view: view || "noSession", q }, ctx)).rows,
  },
  {
    id: "surgery.quality", department: "surgery", title: "AI photo reviews",
    description: "AI photo reviews finished in the period, with the surgical team.",
    filters: ["period:review date", "branch", "rating", "q"],
    columns: [n("reviewedAt", "Reviewed", "date"), ...WHO, n("date", "Surgery date", "date"), n("rating", "Rating"), t("verdict", "Verdict"), t("issueText", "Issues"), t("technique", "Technique"), ...TEAM],
    maxRows: 10_000,
    query: async ({ from, to, branch, rating, q }, ctx) => (await qualityRows({ from, to, branch, rating: int(rating), q }, ctx)).rows,
  },
];
