// "All raw data": every record of a collection, every field of its schema, one column each.
// Columns come from the Mongoose schema, so a field added to a model shows up here by itself.
// Finance collections and patients follow the books (withBooks / mergeBranchFilter).
import AccountTransfer from "@/models/AccountTransfer";
import AdSpend from "@/models/AdSpend";
import Advance from "@/models/Advance";
import Borrowing from "@/models/Borrowing";
import CampaignLead from "@/models/CampaignLead";
import CollabCase from "@/models/CollabCase";
import CollabSettlement from "@/models/CollabSettlement";
import DeleteLog from "@/models/DeleteLog";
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
import { COLLAB_BRANCHES } from "@/lib/branches";
import { ENTITY_DATE_FIELD, mergeBranchFilter } from "@/lib/entities";
import { branchMatch, withBooks } from "@/lib/owner/matches";
import { dateMatch } from "@/lib/owner/periods";

const SECRET = /password|token|secret|otp|hash/i; // never exported, whatever the model
const SKIP = new Set(["__v"]);

// "personal.visitDate" → "Personal: visit date"; "_id" → "Record id".
export function labelOf(path) {
  if (path === "_id") return "Record id";
  const words = (s) => s.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").toLowerCase().trim();
  const parts = path.split(".").map(words);
  const last = parts.pop();
  const text = parts.length ? `${parts.join(" ")}: ${last}` : last;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function schemaColumns(schema) {
  const cols = [];
  schema.eachPath((path, type) => {
    if (SKIP.has(path) || SECRET.test(path) || path.includes(".$")) return;
    const kind = type.instance;
    cols.push({ key: path, label: labelOf(path), type: kind === "Date" ? "datetime" : kind === "Number" ? "number" : undefined, kind });
  });
  return cols;
}

const at = (doc, path) => path.split(".").reduce((v, k) => (v === null || v === undefined ? v : v[k]), doc);
const scrub = (v) => JSON.parse(JSON.stringify(v, (k, x) => (SECRET.test(k) ? undefined : x)));
// One flat row; ids as text, yes/no, lists joined, nested lists as JSON (secrets dropped there too).
export function flatRow(doc, cols) {
  const row = {};
  for (const c of cols) {
    const v = at(doc, c.key);
    if (v === null || v === undefined) continue;
    if (c.kind === "Array") row[c.key] = v.every((x) => x === null || typeof x !== "object" || x?._bsontype === "ObjectId") ? v.map(String).join(", ") : JSON.stringify(scrub(v));
    else if (c.kind === "Boolean") row[c.key] = v ? "Yes" : "No";
    else if (c.kind === "Mixed" || (typeof v === "object" && !(v instanceof Date) && v?._bsontype !== "ObjectId")) row[c.key] = JSON.stringify(scrub(v));
    else row[c.key] = c.type ? v : String(v);
  }
  return row;
}

/*
 * books: (entity, filter) → filter with the books applied; null = shared data (no books).
 * dateField: what the period applies to; null = everything as of now.
 */
function raw({ id, title, model, description, dateField = "createdAt", branchField = "branch", books = null }) {
  const columns = schemaColumns(model.schema);
  const filterOf = ({ from, to, branch }, ctx) => {
    let f = { ...(branchField && branchMatch(branch, branchField)), ...(dateField && from && { [dateField]: dateMatch({ from, to }) }) };
    if (books) f = books(ctx.entity, f);
    return f;
  };
  return {
    id, department: "raw", title, raw: true,
    description: `${description} Every field, one row per record${dateField ? `; period on ${labelOf(dateField).toLowerCase()}` : ", as of now"}.`,
    filters: [...(dateField ? [`period:${labelOf(dateField).toLowerCase()}`] : []), ...(branchField ? ["branch"] : [])],
    columns, maxRows: 100_000,
    count: (filters, ctx) => model.countDocuments(filterOf(filters, ctx)),
    query: async function* (filters, ctx) {
      const cursor = model.find(filterOf(filters, ctx)).sort(dateField ? { [dateField]: 1, _id: 1 } : { _id: 1 }).lean().cursor({ batchSize: 1000 });
      for await (const doc of cursor) yield flatRow(doc, columns);
    },
  };
}

const finance = (key, field = "branch") => (entity, f) => withBooks(entity, f, field, key);
const collab = (entity, f) => mergeBranchFilter(entity, { ...f, clinic: f.clinic || { $in: COLLAB_BRANCHES } }, "clinic"); // entity: date-field — collab clinics are Ryan's
const T = ENTITY_DATE_FIELD;

export const RAW_DATASETS = [
  raw({ id: "raw.transactions", title: "All transactions", model: Transactions, dateField: T.Transactions, books: finance("Transactions"), description: "Every revenue and expense entry, all categories, with approval status, settlement flags and linked payable / receivable ids." }),
  raw({ id: "raw.patients", title: "All patients", model: Patient, branchField: "personal.branch", books: (e, f) => mergeBranchFilter(e, f, "personal.branch", "createdAt"), description: "Every patient record added in the period, all fields (personal, counselling, medical, payments, documents as links)." }),
  raw({ id: "raw.employees", title: "All staff", model: Employee, dateField: null, description: "Every staff record, active and inactive." }),
  raw({ id: "raw.payables", title: "All payables", model: Payable, dateField: T.Payable, books: finance("Payable"), description: "Every payable (bill to pay) raised in the period." }),
  raw({ id: "raw.receivables", title: "All receivables", model: Receivable, dateField: T.Receivable, books: finance("Receivable"), description: "Every receivable (money to receive) raised in the period." }),
  raw({ id: "raw.advances", title: "All advances", model: Advance, dateField: T.Advance, books: finance("Advance"), description: "Every advance paid or received." }),
  raw({ id: "raw.borrowings", title: "All borrowings", model: Borrowing, dateField: T.Borrowing, books: finance("Borrowing"), description: "Every loan taken or given." }),
  raw({ id: "raw.contras", title: "All contras (account transfers)", model: AccountTransfer, dateField: T.AccountTransfer, books: finance("AccountTransfer"), description: "Every transfer between our own accounts." }),
  raw({ id: "raw.suspense", title: "All suspense entries", model: SuspenseEntry, dateField: T.SuspenseEntry, books: finance("SuspenseEntry"), description: "Every suspense entry." }),
  raw({ id: "raw.vendors", title: "All vendors", model: Vendor, dateField: null, branchField: null, description: "Every vendor." }),
  raw({ id: "raw.stocks", title: "All stock items", model: Stock, dateField: null, branchField: null, description: "Every stock item now." }),
  raw({ id: "raw.collabCases", title: "All collab cases", model: CollabCase, branchField: "clinic", books: collab, description: "Every collab case created in the period." }),
  raw({ id: "raw.collabSettlements", title: "All collab settlements", model: CollabSettlement, dateField: "date", branchField: "clinic", books: collab, description: "Every settlement with a collab clinic." }),
  raw({ id: "raw.candidates", title: "All candidates", model: Interviewer, branchField: null, description: "Every candidate added in the period." }),
  raw({ id: "raw.onboardings", title: "All onboardings", model: Onboarding, branchField: "details.branch", description: "Every onboarding started in the period (upload links' secrets are never included)." }),
  raw({ id: "raw.leads", title: "All CRM enquiries", model: Leads, branchField: null, description: "Every enquiry saved in the CRM (website, Google, Meta, forms)." }),
  raw({ id: "raw.campaignLeads", title: "All campaign leads", model: CampaignLead, dateField: "leadDate", books: (e, f) => mergeBranchFilter(e, f, "branch", "leadDate"), description: "Every lead uploaded from ad campaigns." }),
  raw({ id: "raw.adSpend", title: "All ad spend entries", model: AdSpend, dateField: "date", books: (e, f) => mergeBranchFilter(e, f, "branch", "date"), description: "Every daily ad spend entry." }),
  raw({ id: "raw.deletedLog", title: "Deleted records log", model: DeleteLog, dateField: "deletedAt", description: "Every record deleted in the CRM, with who deleted it and a copy of what was deleted." }),
];
