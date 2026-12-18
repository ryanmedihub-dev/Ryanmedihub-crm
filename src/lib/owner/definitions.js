// Every business figure of the owner panel in one plain sentence: the ⓘ text on screen and the
// text the AI assistant uses. Client-safe. The matching queries are in matches.js (server).
import { istPeriodBounds } from "../dates.js";

export const DEFINITIONS = {
  revenue: {
    label: "Money earned",
    short: "All patient payments booked in the period (transplant, PRP/GFC & services, medicines). Excludes settlements, pending or rejected entries, and money collected by an outside party.",
  },
  cashCollected: {
    label: "Cash collected",
    short: "Payments received in cash, UPI, card or bank. Bajaj/Fibe loan payments are not counted here because the money is with the finance company; they're shown separately.",
  },
  throughFinance: { label: "Through Bajaj/Fibe", short: "Patient payments made with a Bajaj or Fibe loan. The money is with the finance company, so it isn't part of cash collected." },
  income: { label: "Income (books)", short: "From the books (same as Close Book P&L): patient payments plus receivables raised in the period." },
  expensesBooks: { label: "Expenses (books)", short: "From the books (same as Close Book P&L): expenses paid plus payables raised in the period (salaries, rent, vendors and others)." },
  profit: { label: "Profit (books)", short: "From the books (same as Close Book P&L): all income minus all expenses recognised in the period, including salaries and rent raised as payables. Income can include more than patient payments." },
  margin: { label: "Margin", short: "Profit (books) ÷ income (books)." },
  moneyIn: { label: "Money in", short: "Cash collected in the period: cash, UPI, card or bank (not Bajaj/Fibe)." },
  moneyOut: { label: "Money out", short: "Payments made from cash and bank accounts in the period (expenses, salaries, vendors and others), cash basis." },
  cashProfit: { label: "Cash profit", short: "Money in − money out. A cash-in-hand view; the headline profit is the books profit." },
  payments: { label: "Payments", short: "Number of booked payment entries in the period." },
  payingPatients: { label: "Patients who paid", short: "Different registered patients with at least one booked payment in the period. Walk-in customers without a patient record aren't counted." },
  avgPerPayingPatient: { label: "Average per patient", short: "Money earned from registered patients in the period, divided by how many of them paid." },
  discountGiven: { label: "Discount given", short: "Discount written on the payments booked in the period. It is not part of money earned." },
  byAgent: { label: "By agent", short: "Money paid in this period by patients this agent brought in, whenever they first came." },
  byCounsellor: { label: "By counsellor", short: "Money paid in this period by patients this counsellor counselled, whenever they first came." },
  unattributed: { label: "Unattributed", short: "Payments from walk-ins, or from patients with no agent or counsellor recorded." },
  directClinic: { label: "Direct clinic patients", short: "Patients who came directly to the clinic (no agent). They are not an agent's sales." },
  expenses: { label: "Expenses", short: "All expenses booked in the period. Excludes settlements, pending or rejected entries, and expenses paid by an outside party." },
  newPatients: { label: "New patients added", short: "Patients added to the system in the period, by the day they were added." },
  appointments: { label: "Appointments", short: "Patients whose visit date is in the period." },
  consulted: { label: "Came for consult", short: "Patients with a visit date in the period who came: they were counselled or have paid." },
  notVisited: { label: "Didn't come", short: "Patients with a visit date in the period who haven't been counselled. Includes today's patients until they are seen." },
  conversionRate: { label: "Conversion rate", short: "Of the patients who came in the period, how many have paid something." },
  fullyPaid: { label: "Fully paid", short: "Converted patients with nothing left to pay, or whose surgery is done." },
  pendingDues: { label: "Pending from patients", short: "Package amount minus discount minus money received, as recorded on each booked patient, as of now. Open receivables are a separate ledger, shown in Finance. Counts patients who visited on or after 1 Jan 2026." },
  waitingSurgery: { label: "Waiting for surgery date", short: "Paid patients (full payment or booking amount) with no surgery date yet, as of now. Counts patients who visited on or after 1 Jan 2026." },
  pace: { label: "Pace", short: "The share of the month gone (IST days, today counted): on day 17 of a 31-day month, 54.8%. Achievement is compared with it: more than 20 points under pace = behind, 10 or more over = ahead. Projected month-end = done so far ÷ days gone × days in the month." },
  joined: { label: "Joined", short: "Staff whose date of joining is in the period, including anyone who has since left. Merged duplicates and the direct-clinic record aren't counted." },
  converted: { label: "Converted", short: "Patients with a visit date in the period who have paid something or had surgery (Booking done, Surgery booked or Closed)." },
  surgeries: { label: "Surgeries done", short: "Patients with a surgery date in the period." },
  alerts: { label: "Alerts", short: "Problems the panel finds on its own once a day, at 7 AM (stuck patients, money not settled, data not entered, people behind target). Each is open, snoozed or resolved; it resolves itself when the problem is gone. Counts follow the books chosen." },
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

// ── Inventory (part 05) ──
export const LOW_STOCK_UNITS = 10; // "Low stock" = 1 to 10 units left; 0 or less = out of stock
const DAY_MS = 86_400_000;
// One stock item's state. Expired = expiry date reached (as on the stock dashboard).
export function stockState({ totalQuantity, expiry }, now = new Date()) {
  const qty = totalQuantity || 0;
  const left = expiry ? new Date(expiry).getTime() - now.getTime() : null;
  const expired = left !== null && left <= 0;
  return {
    out: qty <= 0, low: qty > 0 && qty <= LOW_STOCK_UNITS, expired,
    daysToExpiry: left === null ? null : Math.floor(left / DAY_MS),
    expiring30: !expired && left !== null && left < 30 * DAY_MS,
    expiring90: !expired && left !== null && left < 90 * DAY_MS,
  };
}
// Value of stock at purchase cost and at MRP. Items with no purchase cost are counted, not valued at 0 silently.
export function stockValue(items) {
  let cost = 0, mrp = 0, noCost = 0;
  for (const s of items) {
    const q = Math.max(0, s.totalQuantity || 0);
    if (s.purchaseAmt > 0) cost += q * s.purchaseAmt; else noCost += 1;
    mrp += q * (s.mrp || 0);
  }
  return { cost: Math.round(cost * 100) / 100, mrp: Math.round(mrp * 100) / 100, noCost };
}

// ── Fixes 01 ──
// Payment method codes (Transactions.method) paid through a loan company: the money is with the
// finance company, so it isn't cash collected. The codes, not the accounts: Mumbai routes Bajaj to
// "Bajjaj Loan ( Mumbai )" / "Mumbai Receipts", so the account isn't a reliable flag.
export const FINANCED_METHODS = ["bajaj_loan", "fibe_loan"];

// The staff record patients are referenced to when they came straight to the clinic (no agent).
// Not a person: never ranked as an agent, not in staff lists or headcount. Checked 17 Dec 2026: one
// record, "Ryan" (inactive, 1,775 patients); nothing is merged into it. Ids, never matched by name.
export const DIRECT_CLINIC_EMPLOYEE_IDS = ["691e9d24164751f6ae6a313b"];
export const DIRECT_KEY = "direct";
// "Other" in the CRM's staff dropdowns: inactive records that stand for a name nobody entered. Counted in
// totals, never ranked as a person. Counsellor (207 of 534 consultations on 1–17 Dec 2026), then HR, Doctor,
// Technician, Implanter, Agent, Others. Ids, never matched by name.
export const PLACEHOLDER_EMPLOYEE_IDS = ["691e9d24164751f6ae6a313d", "69bd3e186706eb9cf318ffc9", "6b23807c244aad1867d45363", "6b23807c244aad1867d45364", "6b23807c244aad1867d45365", "6b23807c244aad1867d45366", "6b23807c244aad1867d45367"];
export const isPlaceholder = (id) => PLACEHOLDER_EMPLOYEE_IDS.includes(String(id || ""));
export const isDirectClinic = (id) => DIRECT_CLINIC_EMPLOYEE_IDS.includes(String(id || ""));

// Patient dues and "waiting for a surgery date" count only patients who visited on or after this
// day (no visit date: the day they were added). Older records are legacy.
export const DUES_SINCE = "2026-01-01";
export function duesSinceMatch() {
  const since = new Date(`${DUES_SINCE}T00:00:00+05:30`);
  return { $or: [{ "personal.visitDate": { $gte: since } }, { "personal.visitDate": null, createdAt: { $gte: since } }] };
}

// Who joined in a period (IST days): inactive staff included, merged duplicates and the direct-clinic
// record left out. HR and Team both count this way.
export function joinersMatch(from, to) {
  return { mergedInto: null, dateOfJoining: istPeriodBounds(from, to), _id: { $nin: DIRECT_CLINIC_EMPLOYEE_IDS } };
}

// The books P&L (getPnl, as Close Book) reads a period's last day up to its start, so on a single day
// the payables and receivables raised that day aren't in it. Shown under the profit for one day.
export const SINGLE_DAY_NOTE = "Bills raised this day aren't in the books profit yet";
