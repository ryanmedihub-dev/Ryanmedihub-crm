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
  appointments: { label: "Appointments", short: "Patients whose visit date is in the period." },
  consulted: { label: "Visited", short: "Patients with a visit date in the period who came and were counselled (status is not New or Not visited)." },
  converted: { label: "Converted", short: "Patients with a visit date in the period who have paid something or had surgery (Booking done, Surgery booked or Closed)." },
  surgeries: { label: "Surgeries done", short: "Patients with a surgery date in the period." },
};
