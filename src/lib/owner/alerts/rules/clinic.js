// entity: exempt — alert rules read all books; each finding is tagged with its books (booksOf / entityOfRow) and the API filters by the active books.
// Clinic & patients: patients stuck between consultation, booking and full payment.
import Patient from "@/models/Patient";
import Transactions from "@/models/Transactions";
import { DUES_SINCE, duesSinceMatch } from "@/lib/owner/definitions";
import { revenueTxnMatch } from "@/lib/owner/matches";
import { duesRows } from "@/lib/owner/metrics/patients";
import { booksOf, groupFindings, plural, rupees } from "@/lib/owner/alerts/findings";
import { daysAgo, istDayRange } from "@/lib/owner/alerts/time";

const patientItem = (p, sub) => ({ type: "patient", id: String(p.id ?? p._id), label: p.name || p.personal?.name || "Unnamed", sub, href: `/owner/clinic/patients/${p.id ?? p._id}` });
const byBranch = (r) => `branch:${r.branch || r.personal?.branch || "No branch"}`;
const q = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v != null && v !== "")).toString();

// Pure: is a branch's day of missed appointments worth an alert?
export const missedWorthAlert = ({ total, missed }, { minCount, sharePercent }) => missed > 0 && (missed >= minCount || (total > 0 && (missed / total) * 100 > sharePercent));

export const CLINIC_RULES = [
  {
    id: "clinic.consultedNotConverted", department: "clinic", title: "Consulted but not converted",
    description: "Patients who came for consultation N+ days ago (within the lookback) and haven't paid anything. One alert per branch with at least minCount such patients.",
    defaultSeverity: "warning", settings: { days: 7, lookbackDays: 60, minCount: 3 },
    run: async (s, { now }) => {
      const rows = await Patient.aggregate([
        { $match: { "ops.status": "NOT_CONVERTED", "personal.visitDate": { $gte: daysAgo(now, s.lookbackDays), $lt: daysAgo(now, s.days) } } },
        { $lookup: { from: Transactions.collection.name, localField: "_id", foreignField: "patient", as: "_paid", pipeline: [{ $match: revenueTxnMatch() }, { $limit: 1 }, { $project: { _id: 1 } }] } },
        { $match: { _paid: { $size: 0 } } },
        { $sort: { "personal.visitDate": 1 } },
        { $project: { name: "$personal.name", branch: "$personal.branch", visitDate: "$personal.visitDate" } },
      ]);
      return groupFindings(CLINIC_RULES[0], rows, {
        scopeOf: byBranch, booksOf: (r) => booksOf(r.branch, r.visitDate),
        build: (list, { label }) => list.length < s.minCount ? null : ({
          title: `${plural(list.length, "patient")} consulted ${s.days}+ days ago, not converted · ${label}`,
          detail: `Came between ${s.lookbackDays} and ${s.days} days ago and have paid nothing yet.`,
          href: `/owner/clinic/follow-ups?${q({ status: "NOT_CONVERTED", olderThan: s.days, branch: label })}`,
          items: list.map((p) => patientItem(p, `Visited ${new Date(p.visitDate).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })}`)),
        }),
      });
    },
  },
  {
    id: "clinic.bookingNotCompleted", department: "clinic", title: "Booking not completed",
    description: `Booked patients (part paid) whose last payment was more than N days ago, visit since ${DUES_SINCE}. One alert per branch; amount = what they still owe.`,
    defaultSeverity: "warning", settings: { days: 30 },
    run: async (s, { now }) => {
      const match = { $and: [{ "ops.status": "BOOKING_DONE", "payments.pendingAmount": { $gt: 0 } }, duesSinceMatch()] };
      const rows = (await duesRows({ match, sort: "oldest" }, { entity: "ALL" })).filter((r) => r.daysSincePayment === null || r.daysSincePayment > s.days);
      return groupFindings(CLINIC_RULES[1], rows, {
        scopeOf: byBranch, booksOf: (r) => booksOf(r.branch, r.visitDate || r.createdAt),
        build: (list, { label }) => ({
          title: `${plural(list.length, "booking")} not completed in ${s.days}+ days · ${label}`,
          detail: `Booked, still owe ${rupees(list.reduce((t, r) => t + r.pending, 0))}; no payment in ${s.days}+ days.`,
          amount: list.reduce((t, r) => t + r.pending, 0),
          href: `/owner/clinic/dues?${q({ status: "BOOKING_DONE", noPaymentDays: s.days, branch: label })}`,
          items: list.map((p) => patientItem(p, `Owes ${rupees(p.pending)} · ${p.daysSincePayment === null ? "never paid" : `last paid ${p.daysSincePayment} days ago`}`)),
        }),
      });
    },
  },
  {
    id: "clinic.missedAppointments", department: "clinic", title: "Missed appointments yesterday",
    description: "A branch where at least minCount appointments yesterday didn't come, or more than sharePercent % of the day's appointments.",
    defaultSeverity: "info", settings: { minCount: 5, sharePercent: 30 },
    run: async (s, { now }) => {
      const { day, start, end } = istDayRange(now, -1);
      const rows = await Patient.aggregate([
        { $match: { "personal.visitDate": { $gte: start, $lt: end } } },
        { $group: { _id: "$personal.branch", total: { $sum: 1 }, missed: { $push: { $cond: [{ $eq: ["$ops.status", "NOT_VISITED"] }, { _id: "$_id", name: "$personal.name" }, "$$REMOVE"] } } } },
        { $project: { branch: "$_id", total: 1, missed: 1 } },
      ]);
      return groupFindings(CLINIC_RULES[2], rows, {
        scopeOf: byBranch, booksOf: (r) => booksOf(r.branch, start),
        build: ([r], { label }) => !missedWorthAlert({ total: r.total, missed: r.missed.length }, s) ? null : ({
          title: `${r.missed.length} of ${r.total} appointments didn't come yesterday · ${label}`,
          detail: `Patients booked for ${day} marked "not visited".`,
          count: r.missed.length,
          href: `/owner/clinic/appointments?${q({ preset: "yesterday", status: "NOT_VISITED", branch: label })}`,
          items: r.missed.map((p) => patientItem(p, "Not visited")),
        }),
      });
    },
  },
  {
    id: "clinic.highDuesAging", department: "clinic", title: "Big dues not paid into",
    description: `Patients owing more than minAmount whose last payment was more than N days ago (visit since ${DUES_SINCE}). Critical when they owe more than criticalTotal together.`,
    defaultSeverity: "warning", settings: { minAmount: 50_000, days: 45, criticalTotal: 10_00_000 },
    run: async (s) => {
      const rows = (await duesRows({ minAmount: s.minAmount, sort: "oldest", branch: "All" }, { entity: "ALL" })).filter((r) => r.daysSincePayment === null || r.daysSincePayment > s.days);
      return groupFindings(CLINIC_RULES[3], rows, {
        scopeOf: () => "company", booksOf: (r) => booksOf(r.branch, r.visitDate || r.createdAt),
        build: (list) => {
          const amount = list.reduce((t, r) => t + r.pending, 0);
          return {
            severity: amount > s.criticalTotal ? "critical" : "warning",
            title: `${plural(list.length, "patient")} owe ${rupees(amount)}, no payment in ${s.days}+ days`,
            detail: `Each owes more than ${rupees(s.minAmount)}.`,
            amount,
            href: `/owner/clinic/dues?${q({ minPending: s.minAmount, noPaymentDays: s.days })}`,
            items: [...list].sort((a, b) => b.pending - a.pending).map((p) => patientItem(p, `${p.branch} · owes ${rupees(p.pending)}`)),
          };
        },
      });
    },
  },
];
