// Every business figure of the owner panel in one plain sentence: the ⓘ text on screen and the
// text the AI assistant uses. Client-safe. The matching queries are in matches.js (server).
export const DEFINITIONS = {
  revenue: {
    label: "Money earned",
    short: "All patient payments booked in the period (transplant, PRP/GFC & services, medicines). Excludes settlements, pending or rejected entries, and money collected by an outside party.",
  },
  cashCollected: {
    label: "Cash collected",
    short: "Money earned that actually came in, by cash, UPI, card, bank transfer or loan. Leaves out adjustments such as offset settlements and medicines included in a package.",
  },
  payments: { label: "Payments", short: "Number of booked payment entries in the period." },
  payingPatients: { label: "Patients who paid", short: "Different registered patients with at least one booked payment in the period. Walk-in customers without a patient record aren't counted." },
  avgPerPayingPatient: { label: "Average per patient", short: "Money earned from registered patients in the period, divided by how many of them paid." },
  discountGiven: { label: "Discount given", short: "Discount written on the payments booked in the period. It is not part of money earned." },
  byAgent: { label: "By agent", short: "Money paid in this period by patients this agent brought in, whenever they first came." },
  byCounsellor: { label: "By counsellor", short: "Money paid in this period by patients this counsellor counselled, whenever they first came." },
  unattributed: { label: "Unattributed", short: "Payments from walk-ins, or from patients with no agent or counsellor recorded." },
  expenses: { label: "Expenses", short: "All expenses booked in the period. Excludes settlements, pending or rejected entries, and expenses paid by an outside party." },
  newPatients: { label: "New patients added", short: "Patients added to the system in the period, by the day they were added." },
  appointments: { label: "Appointments", short: "Patients whose visit date is in the period." },
  consulted: { label: "Came for consult", short: "Patients with a visit date in the period who came: they were counselled or have paid." },
  notVisited: { label: "Didn't come", short: "Patients with a visit date in the period who haven't been counselled. Includes today's patients until they are seen." },
  conversionRate: { label: "Conversion rate", short: "Of the patients who came in the period, how many have paid something." },
  fullyPaid: { label: "Fully paid", short: "Converted patients with nothing left to pay, or whose surgery is done." },
  pendingDues: { label: "Pending from patients", short: "Package amount minus discount minus money received, as recorded on each booked patient, as of now. Open receivables are a separate ledger, shown in Finance." },
  converted: { label: "Converted", short: "Patients with a visit date in the period who have paid something or had surgery (Booking done, Surgery booked or Closed)." },
  surgeries: { label: "Surgeries done", short: "Patients with a surgery date in the period." },
};

// The owner's words for a patient's stored status, in journey order.
export const STATUS_LABELS = {
  NEW: "Upcoming",
  NOT_VISITED: "Didn't come",
  CONSULTED: "Consulted", // legacy; nothing sets it now
  NOT_CONVERTED: "Not converted",
  BOOKING_DONE: "Booking done",
  SURGERY_BOOKED: "Fully paid",
  CLOSED: "Surgery done",
};
export const PRP_LABELS = { PRP: "PRP", GFC: "GFC", Canacot: "Canacot", Biotin: "Biotin", Mesotherapy: "Mesotherapy" };

// Staff groups. Roles are typed in freely, so each group lists words to look for, in order: the
// first group with a match wins (so "medical director" is a doctor, "sales manager" an agent).
export const ROLE_GROUPS = [
  { id: "agents", label: "Agents", match: ["agent", "tele ?caller", "sales", "bdm"] },
  { id: "counsellors", label: "Counsellors", match: ["counsel+[oe]r", "consultant"] },
  { id: "doctors", label: "Doctors", match: ["doctor", "dr\\b", "surgeon", "medical director"] },
  { id: "technicians", label: "Technicians", match: ["tech", "implant", "grafting", "ot staff", "ot helper", "prp"] },
  { id: "reception", label: "Reception", match: ["reception", "front desk", "co-?ord", "cordinator", "customer support"] },
  { id: "hr", label: "HR", match: ["hr\\b", "human resource", "recruit", "trainer"] },
  { id: "finance", label: "Finance", match: ["account", "financ", "mis\\b"] },
  { id: "marketing", label: "Marketing", match: ["marketing", "marketer", "seo", "digital", "camera"] },
  { id: "management", label: "Management", match: ["manager", "tl\\b", "team lead", "director", "ceo\\b", "agm\\b", "head\\b"] },
  { id: "other", label: "Other", match: [] },
];
const ROLE_TESTS = ROLE_GROUPS.map((g) => [g.id, g.match.length ? new RegExp(`\\b(?:${g.match.join("|")})`) : null]);
export function roleGroupOf(role) {
  const r = String(role || "").toLowerCase().replace(/\s+/g, " ").trim();
  return ROLE_TESTS.find(([, test]) => test?.test(r))?.[0] || "other";
}
