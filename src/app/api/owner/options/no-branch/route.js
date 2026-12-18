// entity: exempt — only says whether any row has no branch (to show the "No branch" option); the lists it opens filter by books.
import AdCampaign from "@/models/AdCampaign";
import Employee from "@/models/Employee";
import Patient from "@/models/Patient";
import Payable from "@/models/Payable";
import Receivable from "@/models/Receivable";
import SuspenseEntry from "@/models/SuspenseEntry";
import Transactions from "@/models/Transactions";
import { NO_BRANCH, branchMatch } from "@/lib/owner/filters";
import { ownerRoute } from "@/lib/owner/route";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

// GET → per department: are there records with no branch recorded? The filter bar offers
// "No branch recorded" only where there are. exists() stops at the first match; cached 10 minutes.
const none = (Model, field, extra = {}) => Model.exists({ ...extra, ...branchMatch(NO_BRANCH, field) }).then(Boolean);
export const GET = ownerRoute(async () => {
  const [patients, txns, payables, receivables, suspense, staff, campaigns] = await Promise.all([
    none(Patient, "personal.branch"), none(Transactions, "branch"), none(Payable, "branch"), none(Receivable, "branch"),
    none(SuspenseEntry, "branch"), none(Employee, "branch", { mergedInto: null }), none(AdCampaign, "branch"),
  ]);
  return {
    dashboard: patients, branches: patients, sales: patients, clinic: patients, surgery: patients,
    finance: txns || payables || receivables || suspense, people: staff, marketing: campaigns, collab: false, inventory: false,
  };
}, { cacheTtl: 600 });
