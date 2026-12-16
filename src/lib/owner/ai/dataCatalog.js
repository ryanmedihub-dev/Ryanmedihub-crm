// entity: exempt — field descriptions only; query_data applies the books (withBooks) in queryData.js
// What query_data may read: Mongo collection → model, books rule and the meaning of the main fields.
// The full field list (with types and enum values) comes from the model's schema in describe().
import AccountTransfer from "@/models/AccountTransfer";
import AdCampaign from "@/models/AdCampaign";
import AdSpend from "@/models/AdSpend";
import Advance from "@/models/Advance";
import Borrowing from "@/models/Borrowing";
import CampaignLead from "@/models/CampaignLead";
import CollabCase from "@/models/CollabCase";
import CollabSettlement from "@/models/CollabSettlement";
import Employee from "@/models/Employee";
import Interviewer from "@/models/Interviewer";
import Leads from "@/models/Leads";
import Onboarding from "@/models/Onboarding";
import Patient from "@/models/Patient";
import Payable from "@/models/Payable";
import Receivable from "@/models/Receivable";
import Stock from "@/models/Stock";
import SuspenseEntry from "@/models/SuspenseEntry";
import Transactions from "@/models/Transactions";
import Vendor from "@/models/Vendor";
import { ALL_BRANCHES, COLLAB_BRANCHES, MAIN_BRANCHES } from "@/lib/branches";
import { CONVERTED_STATUSES, NOT_CONSULTED_STATUSES } from "@/lib/owner/matches";
import { revenueMatch } from "@/lib/transactionFilters";

// Field names that never reach the model, in results or in pipelines.
export const REDACTED = ["password", "sessionVersion", "tokenHash", "documents", "receipts", "files", "pdf", "medical", "whatsappApprovalMessages"];

// books: the ENTITY_DATE_FIELD key + branch field the active books are applied with (null = shared).
export const CATALOG = {
  transactions: { model: Transactions, books: ["Transactions", "branch"], about: "Every money entry. costType Revenue (patient payments) or Expenses. amount ₹; date = entry day; branch; transactionCategory TRANSPLANT/SERVICE/MEDICINE/EXPENSE; procedure; method (cash, upi, card, banking, paid_to_external = collected by someone else…); furtherMode = account; patient (id), patientName; expense = expense head, expenseType = sub-type; approvalStatus (PENDING/REJECTED don't count); isSettlement true = settlement row (not new money)." },
  patients: { model: Patient, books: ["Patient", "personal.branch"], about: "Patients. personal.name/phone/branch/visitDate (appointment day)/reference (agent employee id); counselling.counsellor (employee id), counselling.finlpackage; payments.totalAmount, amountReceived, pendingAmount, discount; ops.status (journey status); surgery.surgeryDate, surgery.technique, surgery.graftsImplanted; createdAt = day added. Medical fields and documents are never available." },
  employees: { model: Employee, books: null, about: "Staff. name, employeeId (code), role (free text designation), branch, isactive, dateOfJoining, salaryStructure.baseSalary, mergedInto (non-null = duplicate merged away: exclude)." },
  payables: { model: Payable, books: ["Payable", "branch"], about: "Bills we must pay. payee.label/kind, purpose (SALARY, RENT, INCENTIVE, PATIENT_COMMISSION…), totalAmount, createdAt = raised, dueDate, branch, isCancelled. Paid amounts come from linked transactions: use the finance tools for paid / pending." },
  receivables: { model: Receivable, books: ["Receivable", "branch"], about: "Money others owe us. payer.label/kind, purpose, totalAmount, createdAt, branch, isCancelled. Use finance tools for received / pending." },
  advances: { model: Advance, books: ["Advance", "branch"], about: "Advances paid or received; date, amount, party, branch." },
  borrowings: { model: Borrowing, books: ["Borrowing", "branch"], about: "Loans taken or given; date, amount, party, branch." },
  accounttransfers: { model: AccountTransfer, books: ["AccountTransfer", "branch"], about: "Contra entries: transfers between our own accounts; date, amount, from / to account." },
  suspenseentries: { model: SuspenseEntry, books: ["SuspenseEntry", "branch"], about: "Suspense entries (money not yet identified); date, amount, status." },
  stocks: { model: Stock, books: null, about: "Inventory items now: name, totalQuantity (units left), unit, mrp, purchaseAmt, soldAmt, expiry, location." },
  vendors: { model: Vendor, books: null, about: "Vendors (suppliers)." },
  collabcases: { model: CollabCase, books: null, about: `Collab clinic cases (partner cities, Ryan's books). clinic (one of ${COLLAB_BRANCHES.join(", ")}), patient, procedure, packageAmount, clinicShare, status OPEN/SETTLED/CANCELLED, createdAt. Tracking restarted 1 Nov 2026.` },
  collabsettlements: { model: CollabSettlement, books: null, about: "Settlements with collab clinics: clinic, direction WE_PAID/THEY_PAID, amount, date, coveredCases." },
  interviewers: { model: Interviewer, books: null, about: "Job candidates: name, position, source (qr = walk-in, direct), status Applied/Interview Scheduled/Selected/Rejected/On Hold, assignedHr (employee id), createdAt = added, hiredEmployeeId." },
  onboardings: { model: Onboarding, books: null, about: "Onboarding of selected candidates: details.name/designation/branch, status DOCS_PENDING/DOCS_SUBMITTED/EMPLOYEE_CREATED/OFFER_ISSUED/CANCELLED, createdAt." },
  leads: { model: Leads, books: null, about: "CRM enquiries (website / forms): name, phone, tag (Google Leads, Meta Leads, Form Leads, Collab Leads), createdAt. No branch." },
  campaignleads: { model: CampaignLead, books: null, about: "Leads uploaded from ad campaigns: campaign (id), platform Meta/Google, branch, leadDate, phoneNormalized." },
  adspends: { model: AdSpend, books: null, about: "Daily ad spend entered per campaign: date, campaignId, platform, branch, amount, clicks." },
  adcampaigns: { model: AdCampaign, books: null, about: "Ad campaigns: name, platform, branch, status, dailyBudget." },
};

export const RULES = [
  `Branches: main ${MAIN_BRANCHES.join(", ")}; collab cities ${COLLAB_BRANCHES.join(", ")}. All: ${ALL_BRANCHES.length}.`,
  `Patient ops.status: not consulted = ${NOT_CONSULTED_STATUSES.join(", ")}; converted = ${CONVERTED_STATUSES.join(", ")}.`,
  `Money earned (revenue) = transactions matching ${JSON.stringify(revenueMatch())} (no settlements, no pending/rejected, no money collected by an outside party). Its sum of amount is the revenue figure.`,
  "Dates are stored in UTC; an IST day D runs from (D-1)T18:30:00Z to DT18:29:59.999Z. Use {\"$date\":\"...\"} for dates and {\"$oid\":\"...\"} for ids.",
];

const skip = (p) => p === "__v" || REDACTED.some((r) => p === r || p.startsWith(`${r}.`) || p.split(".").includes(r));
export function describe(collection) {
  const c = CATALOG[collection];
  if (!c) return { error: `Unknown collection. Allowed: ${Object.keys(CATALOG).join(", ")}` };
  const fields = [];
  c.model.schema.eachPath((path, type) => {
    if (skip(path) || path.includes(".$")) return;
    fields.push(`${path}: ${type.instance}${type.enumValues?.length ? ` (${type.enumValues.join("|")})` : ""}`);
  });
  return { collection, about: c.about, booksApplied: !!c.books, fields, rules: RULES };
}
