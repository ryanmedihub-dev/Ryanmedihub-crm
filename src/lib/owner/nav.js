import {
  Bell, Boxes, FileDown, Handshake, IdCard, LayoutDashboard, Megaphone, MapPin, Settings, Sparkles, Stethoscope, Syringe, TrendingUp, Wallet,
} from "lucide-react";

/*
 * The owner panel's one navigation tree: sidebar, breadcrumbs, page headers, placeholders and the
 * page assistant's context (part 02) all read it. part: the v2 part that builds a page still shown
 * as a placeholder. hidden: not in the nav (the route isn't built either).
 */
const CALLS = process.env.NEXT_PUBLIC_OWNER_CALLS === "true";
const sub = (href, label, description, extra) => ({ href: `/owner${href}`, label, description, ...extra });

export const NAV = [
  {
    title: "Home",
    items: [
      { id: "home", label: "Home", href: "/owner/dashboard", icon: LayoutDashboard, exact: true, description: "Business pulse: money, patients, surgery and what needs attention." },
      { id: "branches", label: "Branches", href: "/owner/branches", icon: MapPin, part: "05", description: "Every branch side by side, and each branch's 360." },
    ],
  },
  {
    title: "Departments",
    items: [
      {
        id: "sales", label: "Sales", href: "/owner/sales", icon: TrendingUp, part: "06", description: "Sales teams, agents and the patients they bring in.",
        children: [
          sub("/sales", "Overview", "Sales department at a glance.", { exact: true, part: "06" }),
          sub("/sales/teams", "Teams", "Team leaders and their agents.", { part: "06" }),
          sub("/sales/agents", "Agents", "Every sales agent's numbers.", { part: "06" }),
          sub("/sales/patients", "Patients brought", "Patients brought in by sales.", { part: "06" }),
          sub("/sales/performance", "Performance", "Agent and team performance over time.", { part: "06" }),
          sub("/sales/leads", "Leads", "Leads handled by sales.", { part: "06" }),
          sub("/sales/incentives", "Incentives", "Incentives earned by sales staff.", { part: "06" }),
          sub("/sales/calls", "Calls", "Calls made by agents.", { hidden: !CALLS }),
        ],
      },
      {
        id: "clinic", label: "Clinic & Counselling", href: "/owner/clinic", icon: Stethoscope, part: "07", description: "Appointments, consultations, counsellors and patients.",
        children: [
          sub("/clinic", "Overview", "Clinic and counselling at a glance.", { exact: true, part: "07" }),
          sub("/clinic/appointments", "Appointments", "Appointments booked and who came.", { part: "07" }),
          sub("/clinic/consultations", "Consultations", "Consultations and their outcome.", { part: "07" }),
          sub("/clinic/counsellors", "Counsellors", "Each counsellor's conversions.", { part: "07" }),
          sub("/clinic/patients", "Patients", "Every patient, with status, package and dues."),
          sub("/clinic/follow-ups", "Follow-ups", "Patients due for a follow-up.", { part: "07" }),
          sub("/clinic/dues", "Dues", "Patients who still owe money.", { part: "07" }),
        ],
      },
      {
        id: "surgery", label: "Surgery", href: "/owner/surgery", icon: Syringe, description: "OT schedule, surgeries done and the surgical team.",
        children: [
          sub("/surgery", "Overview", "Surgery department at a glance.", { exact: true }),
          sub("/surgery/schedule", "OT schedule", "Upcoming surgeries by date.", { part: "08" }),
          sub("/surgery/waiting", "Waiting for date", "Booked patients without a surgery date.", { part: "08" }),
          sub("/surgery/done", "Surgeries done", "Surgeries done in the period.", { part: "08" }),
          sub("/surgery/team", "Surgical team", "Doctors and technicians.", { part: "08" }),
          sub("/surgery/aftercare", "Aftercare", "Post-surgery follow-ups.", { part: "08" }),
          sub("/surgery/quality", "Photo quality", "AI photo review of closed cases.", { part: "08" }),
        ],
      },
      {
        id: "marketing", label: "Marketing", href: "/owner/marketing", icon: Megaphone, description: "Campaigns, leads, ad spend and enquiries.",
        children: [
          sub("/marketing", "Overview", "Marketing at a glance.", { exact: true }),
          sub("/marketing/campaigns", "Campaigns", "Every campaign and its return.", { part: "09" }),
          sub("/marketing/leads", "Leads", "Leads from ads and the website.", { part: "09" }),
          sub("/marketing/spend", "Ad spend", "Money spent on ads.", { part: "09" }),
          sub("/marketing/uploads", "Uploads", "Ad spend and lead uploads.", { part: "09" }),
          sub("/marketing/platforms", "Meta vs Google", "Platforms compared.", { part: "09" }),
          sub("/marketing/enquiries", "Website enquiries", "Enquiries from the website.", { part: "09" }),
        ],
      },
      {
        id: "finance", label: "Finance", href: "/owner/finance", icon: Wallet, description: "Revenue, books, accounts, dues and expenses.",
        children: [
          sub("/finance", "Overview", "Finance at a glance.", { exact: true }),
          sub("/finance/revenue", "Revenue", "Money earned, by branch, agent, category and method."),
          sub("/finance/transactions", "Transactions", "Every finance entry.", { part: "10" }),
          sub("/finance/close-book", "Close book", "Profit and loss from the books.", { part: "10" }),
          sub("/finance/accounts", "Accounts", "Account balances and ledgers.", { part: "10" }),
          sub("/finance/receivables", "Receivables", "Money owed to the business.", { part: "10" }),
          sub("/finance/payables", "Payables", "Money the business owes.", { part: "10" }),
          sub("/finance/expenses", "Expenses", "Expenses by head and branch.", { part: "10" }),
          sub("/finance/loans", "Loans & advances", "Loans taken and advances given.", { part: "10" }),
          sub("/finance/suspense", "Suspense", "Entries waiting to be sorted.", { part: "10" }),
          sub("/finance/vendors", "Vendors", "Vendors and what is owed to them.", { part: "10" }),
          sub("/finance/books", "Ryan vs La Dolce", "The two books side by side.", { part: "10" }),
          sub("/finance/audit", "Audit", "Who changed what in the books.", { part: "10" }),
        ],
      },
      {
        id: "collab", label: "Collab", href: "/owner/collab", icon: Handshake, ryanOnly: true, description: "Collab clinics, their cases and settlements.",
        children: [
          sub("/collab", "Overview", "Collab clinics at a glance.", { exact: true }),
          sub("/collab/clinics", "Clinics", "Every collab city.", { part: "11" }),
          sub("/collab/cases", "Cases", "Cases from collab clinics.", { part: "11" }),
          sub("/collab/settlements", "Settlements", "What is settled with each clinic.", { part: "11" }),
        ],
      },
      {
        id: "people", label: "HR & People", href: "/owner/people", icon: IdCard, description: "Staff, hiring, onboarding and payroll.",
        children: [
          sub("/people", "Overview", "Hiring, onboarding and joiners.", { exact: true }),
          sub("/people/staff", "Staff directory", "Every staff member and their numbers."),
          sub("/people/hiring", "Hiring", "Candidates and selections.", { part: "11" }),
          sub("/people/onboarding", "Onboarding", "Onboardings and pending documents.", { part: "11" }),
          sub("/people/joiners", "Joiners & exits", "Who joined and who left.", { part: "11" }),
          sub("/people/payroll", "Payroll", "Salary raised and paid.", { part: "11" }),
        ],
      },
      {
        id: "inventory", label: "Inventory", href: "/owner/inventory", icon: Boxes, description: "Stock, expiry and medicine sales.",
        children: [
          sub("/inventory", "Overview", "Inventory at a glance.", { exact: true }),
          sub("/inventory/stock", "Stock", "Every item in stock.", { part: "11" }),
          sub("/inventory/expiry", "Expiry", "Items close to expiry.", { part: "11" }),
          sub("/inventory/sales", "Medicine sales", "Medicines sold to patients.", { part: "11" }),
        ],
      },
    ],
  },
  {
    title: "Tools",
    items: [
      { id: "alerts", label: "Alerts", href: "/owner/alerts", icon: Bell, part: "03", description: "Everything that needs attention." },
      { id: "assistant", label: "AI Assistant", href: "/owner/assistant", icon: Sparkles, description: "Ask about the business in plain words." },
      { id: "downloads", label: "Downloads", href: "/owner/downloads", icon: FileDown, description: "Excel files of every list." },
      { id: "settings", label: "Settings", href: "/owner/settings", icon: Settings, part: "04", description: "Targets and alert rules." },
    ],
  },
];

const visible = (list = []) => list.filter((n) => !n.hidden);

// The tree without hidden entries.
export const navSections = () => NAV.map((s) => ({ ...s, items: visible(s.items).map((i) => ({ ...i, children: i.children && visible(i.children) })) }));

const within = (pathname, href) => pathname === href || pathname.startsWith(href + "/");

// { dept, page } owning pathname: the deepest match. page is the sub-page (or the item itself).
export function findNav(pathname = "") {
  let best = null;
  for (const s of NAV) {
    for (const i of s.items) {
      for (const n of [i, ...(i.children || [])]) {
        if (within(pathname, n.href) && (!best || n.href.length > best.page.href.length)) best = { dept: i, page: n };
      }
    }
  }
  return best;
}
