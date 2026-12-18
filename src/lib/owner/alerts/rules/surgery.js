// entity: exempt — alert rules read all books; each finding is tagged with its books (booksOf / entityOfRow) and the API filters by the active books.
// Surgery: paid patients without a date, tomorrow's OT without a doctor, surgeries not written up.
import Patient from "@/models/Patient";
import { DUES_SINCE } from "@/lib/owner/definitions";
import { missingDetails } from "@/lib/owner/metrics/surgery";
import { isOlderThan, waitingAll } from "@/lib/owner/metrics/surgeryDept";
import { booksOf, branchParam, groupFindings, plural } from "@/lib/owner/alerts/findings";
import { istDayRange, istStart } from "@/lib/owner/alerts/time";

const fmt = (d) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const patientItem = (p, sub) => ({ type: "patient", id: String(p._id ?? p.id), label: p.name || "Unnamed", sub, href: `/owner/clinic/patients/${p._id ?? p.id}` });

// Branch and books follow the patient's branch, as on the Surgery pages: the location is free text ("VAISHALI", "MUMBAI ").
export const SURGERY_RULES = [
  {
    id: "surgery.bookedNoDate", department: "surgery", title: "Booked, no surgery date",
    description: `Fully paid patients with no surgery date whose last payment was more than N days ago (visit since ${DUES_SINCE}). Critical when one has waited more than criticalDays.`,
    defaultSeverity: "warning", settings: { days: 14, criticalDays: 30 },
    run: async (s) => {
      const rows = (await waitingAll({ branch: "All" }, { entity: "ALL" })).filter(isOlderThan(s.days)); // the same patients as Surgery → Waiting for date
      return groupFindings(SURGERY_RULES[0], rows, {
        scopeOf: (r) => `branch:${r.branch || "No branch"}`, keyOf: (r) => `patient:${r._id ?? r.id}`, booksOf: (r) => booksOf(r.branch, r.visitDate || r.createdAt),
        build: (list, { label }) => ({
          severity: list.some((r) => r.daysSincePayment === null || r.daysSincePayment > s.criticalDays) ? "critical" : "warning",
          title: `${plural(list.length, "paid patient")} waiting ${s.days}+ days for a surgery date · ${label}`,
          detail: "Paid for surgery, no date given yet.",
          href: `/owner/surgery/waiting?branch=${encodeURIComponent(branchParam(label))}&olderThan=${s.days}`,
          items: list.map((p) => ({ ...patientItem(p), sub: p.daysSincePayment === null ? "No payment date" : `Last paid ${p.daysSincePayment} days ago` })),
        }),
      });
    },
  },
  {
    id: "surgery.tomorrowNoTeam", department: "surgery", title: "Tomorrow's surgery without a doctor",
    description: "Surgeries dated tomorrow (IST) with no doctor assigned.",
    defaultSeverity: "critical", settings: {},
    run: async (s, { now }) => {
      const { day, start, end } = istDayRange(now, 1);
      const rows = await Patient.find({ "surgery.surgeryDate": { $gte: start, $lt: end }, $or: [{ "surgery.doctor": { $size: 0 } }, { "surgery.doctor": null }] })
        .select("personal.name personal.branch surgery.location surgery.surgeryDate").lean();
      return groupFindings(SURGERY_RULES[1], rows, {
        scopeOf: (p) => `branch:${p.personal?.branch || "No branch"}`, keyOf: (p) => `patient:${p._id}:${day}`, booksOf: (p) => booksOf(p.personal?.branch, p.surgery?.surgeryDate),
        build: (list, { label }) => ({
          title: `${plural(list.length, "surgery", "surgeries")} tomorrow with no doctor · ${label}`,
          detail: `Surgery date ${day}; assign the OT team.`,
          href: `/owner/surgery/schedule?branch=${encodeURIComponent(branchParam(label))}&day=${day}`,
          items: list.map((p) => patientItem({ _id: p._id, name: p.personal?.name }, "No doctor assigned")),
        }),
      });
    },
  },
  {
    id: "surgery.doneNoDetails", department: "surgery", title: "Surgery details missing",
    description: "Surgeries in the last N days (date passed) with grafts implanted or technique not recorded.",
    defaultSeverity: "info", settings: { lookbackDays: 30 },
    run: async (s, { now }) => {
      const from = istDayRange(now, -s.lookbackDays).day, to = istDayRange(now, -1).day;
      const rows = await Patient.find({ "surgery.surgeryDate": { $gte: istStart(from), $lt: istDayRange(now, 0).start }, ...missingDetails() }).select("personal.name personal.branch surgery.location surgery.surgeryDate surgery.graftsImplanted surgery.technique").sort({ "surgery.surgeryDate": 1 }).lean();
      return groupFindings(SURGERY_RULES[2], rows, {
        scopeOf: (p) => `branch:${p.personal?.branch || "No branch"}`, keyOf: (p) => `patient:${p._id}`, booksOf: (p) => booksOf(p.personal?.branch, p.surgery?.surgeryDate),
        build: (list, { label }) => ({
          title: `${plural(list.length, "surgery", "surgeries")} without grafts or technique · ${label}`,
          detail: `Surgery done in the last ${s.lookbackDays} days; the record is incomplete.`,
          href: `/owner/surgery/done?branch=${encodeURIComponent(branchParam(label))}&missing=details&from=${from}&to=${to}`,
          items: list.map((p) => patientItem({ _id: p._id, name: p.personal?.name }, `${fmt(p.surgery.surgeryDate)} · missing ${[!p.surgery.graftsImplanted && "grafts", !p.surgery.technique && "technique"].filter(Boolean).join(" and ")}`)),
        }),
      });
    },
  },
];
