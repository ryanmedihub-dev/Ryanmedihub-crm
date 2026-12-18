import {
  Bell, Boxes, FileDown, Handshake, IdCard, LayoutDashboard, Megaphone, MapPin, Settings, Sparkles, Stethoscope, Syringe, TrendingUp, Wallet,
} from "lucide-react";

/*
 * The owner panel's one navigation tree: sidebar, breadcrumbs, page headers, placeholders and the
 * page assistant's context all read it.
 * - part: the v2 part that builds a page still shown as a placeholder. hidden: not in the nav (no route).
 * - assistant: what the page assistant knows about the page: summary, preferred tools (registry metric
 *   ids), DEFINITIONS keys to explain, suggested questions.
 * - detail: the record page under a list (…/[id]): record type, title, its own assistant block.
 */
const CALLS = process.env.NEXT_PUBLIC_OWNER_CALLS === "true";
const sub = (href, label, description, extra) => ({ href: `/owner${href}`, label, description, ...extra });
const ai = (summary, metrics, definitions, suggestions) => ({ summary, metrics, definitions, suggestions });

// Record types a page can register (the API accepts only these) and the tool that reads one by id.
export const RECORD_TYPES = {
  patient: { label: "patient", tool: "patients.details" },
  employee: { label: "staff member", tool: "team.details" },
  teamLeader: { label: "sales team", tool: "salesOrg.team", arg: "tl" },
  branch: { label: "branch", tool: "branches.detail", arg: "branch" },
  campaign: { label: "campaign", tool: "marketing.campaignDetail" },
  lead: { label: "lead", tool: "marketing.leadDetail" },
  transaction: { label: "finance entry", tool: "finance.transactionDetail" },
  account: { label: "account", tool: "finance.accountLedger", arg: "account" },
  receivable: { label: "receivable", tool: "finance.receivableDetail" },
  payable: { label: "payable", tool: "finance.payableDetail" },
  vendor: { label: "vendor", tool: "finance.vendorDetail" },
  collabClinic: { label: "collab clinic", tool: "collab.clinicDetail", arg: "clinic" },
  stock: { label: "stock item", tool: "inventory.stockDetail" },
  candidate: { label: "candidate", tool: "hr.candidateDetail" },
};

const EMPLOYEE_DETAIL = (lens, extra) => ({
  record: "employee", title: "Staff file",
  assistant: ai(`One staff member's file (${lens} view): profile, patients brought or counselled, surgeries, pay and incentives in the period.`,
    ["team.details", "team.incentives", "sales.agentLeaderboard", "team.performance"], ["converted", "revenue", "byAgent"],
    ["Is mahine inka kaam kaisa raha?", "Which of their patients did not convert?", "Inka incentive kitna bana?", "Compare with the team average", ...(extra || [])]),
});

export const NAV = [
  {
    title: "Home",
    items: [
      {
        id: "home", label: "Home", href: "/owner/dashboard", icon: LayoutDashboard, exact: true, description: "Business pulse: money, patients, surgery and what needs attention.",
        assistant: ai("Home: the whole business at a glance: money earned, cash collected, profit (books), patients, surgeries, team and the things that need attention.",
          ["sales.kpis", "finance.kpis", "patients.funnel", "surgery.kpis", "alerts.list", "targets.progress"], ["revenue", "cashCollected", "profit", "converted"],
          ["Aaj ka business kaisa raha?", "Is mahine profit kitna hai?", "What needs my attention today?", "Kal se aaj kitni sales zyada hui?", "Which branch is doing best this month?"]),
      },
      {
        id: "branches", label: "Branches", href: "/owner/branches", icon: MapPin, description: "Every branch side by side, and each branch's 360.",
        assistant: ai("Branches: every branch side by side: money earned, patients, surgeries and profit.",
          ["branches.list", "branches.detail", "sales.byGroup", "patients.funnel"], ["revenue", "profit", "conversionRate", "pendingDues"],
          ["Kaunsi branch sabse aage hai is mahine?", "Which branch has the lowest conversion?", "Branch-wise profit this month", "Delhi vs Noida sales comparison"]),
        detail: {
          record: "branch", title: "Branch 360",
          assistant: ai("One branch's 360: its money, patients, surgeries, team and dues.",
            ["branches.detail", "branches.list", "finance.pnl", "finance.payables", "team.list"], ["revenue", "profit", "converted", "pendingDues"],
            ["Is branch ka mahina kaisa gaya?", "Top agents of this branch", "Is branch mein kitna paisa pending hai?", "Compare this branch with last month"]),
        },
      },
    ],
  },
  {
    title: "Departments",
    items: [
      {
        id: "sales", label: "Sales", href: "/owner/sales", icon: TrendingUp, description: "Sales teams, agents and the patients they bring in.",
        assistant: ai("Sales Department overview: patients brought by agents, conversions and revenue by team.",
          ["salesOrg.tree", "salesOrg.agents", "sales.kpis", "patients.funnel", "targets.list"], ["revenue", "byAgent", "converted", "directClinic", "pace"],
          ["Is mahine kaunsa TL sabse aage hai?", "Top 5 agents by revenue this month", "Kal se aaj kitne patients zyada aaye?", "Which agents brought patients but no conversions?", "Direct clinic vs agent patients this month"]),
        children: [
          sub("/sales", "Overview", "Sales department at a glance.", { exact: true }),
          sub("/sales/teams", "Teams", "Team leaders and their agents.", {
            assistant: ai("Sales teams: each team leader with their agents, patients brought, conversions and revenue.",
              ["salesOrg.tree", "salesOrg.team"], ["byAgent", "converted"],
              ["Kaunsi team sabse aage hai?", "Which TL's team has the best conversion?", "Har team ka revenue batao", "Which team improved most vs last month?"]),
            detail: {
              record: "teamLeader", title: "Team",
              assistant: ai("One team leader's team: their agents and each agent's patients, conversions and revenue.",
                ["salesOrg.team", "salesOrg.tree", "team.details"], ["byAgent", "converted", "revenue"],
                ["Is team ka sabse accha agent kaun hai?", "Which agents in this team are lagging?", "Team ka total revenue is mahine", "Compare this team with the others"]),
            },
          }),
          sub("/sales/agents", "Agents", "Every sales agent's numbers.", {
            assistant: ai("Sales agents: each agent's patients brought, conversions and revenue in the period.",
              ["salesOrg.agents", "salesOrg.agent"], ["byAgent", "converted", "revenue"],
              ["Top 10 agents is mahine", "Kaunse agents ne ek bhi patient convert nahi kiya?", "Which agent has the best conversion rate?", "Agent-wise revenue last 7 days"]),
            detail: EMPLOYEE_DETAIL("sales", ["Iske kitne patients convert hue is mahine?"]),
          }),
          sub("/sales/patients", "Patients brought", "Patients brought in by sales.", {
            assistant: ai("Patients brought in by sales agents in the period, with their status and payments.",
              ["patients.list", "patients.funnel", "salesOrg.agents"], ["appointments", "consulted", "converted", "directClinic"],
              ["Is mahine sales ne kitne patients laaye?", "How many of them came for consultation?", "Kaunse patients aaye par convert nahi hue?", "Patients brought by each agent this week"]),
          }),
          sub("/sales/performance", "Performance", "Agent and team performance over time.", {
            assistant: ai("Sales performance over time: agents and teams by patients, conversions and revenue.",
              ["salesOrg.agents", "salesOrg.tree", "targets.list"], ["conversionRate", "byAgent"],
              ["Pichle mahine se kaun behtar hua?", "Which agents dropped this month?", "Best conversion rate in the team", "Weekly trend of agent revenue"]),
          }),
          sub("/sales/leads", "Leads", "Website, form and collab enquiries.", {
            assistant: ai("Enquiries saved in the CRM (website, forms, collab): where they came from and what happened to them.",
              ["salesOrg.leads", "marketing.crmLeads", "marketing.campaignLeads"], ["appointments", "converted"],
              ["Is mahine kitni leads aayi?", "Leads by source this month", "Kitni leads appointment tak pahunchi?", "Which source gives the best leads?"]),
          }),
          sub("/sales/incentives", "Incentives", "Incentives earned by sales staff.", {
            assistant: ai("Incentives earned by sales staff: per patient and target based, raised and paid.",
              ["salesOrg.incentives", "team.incentives", "team.payroll"], ["byAgent"],
              ["Is mahine kitna incentive bana?", "Which agent earned the most incentive?", "Kitna incentive abhi pay hona baaki hai?", "Incentive vs revenue per agent"]),
          }),
          sub("/sales/calls", "Calls", "Calls made by agents.", { hidden: !CALLS }),
        ],
      },
      {
        id: "clinic", label: "Clinic & Counselling", href: "/owner/clinic", icon: Stethoscope, description: "Appointments, consultations, counsellors and patients.",
        assistant: ai("Clinic & Counselling overview: appointments, who came, counselling conversions, follow-ups and dues.",
          ["patients.funnel", "clinic.dayBoard", "clinic.counsellors", "clinic.followUps", "clinic.duesAgeing"], ["appointments", "consulted", "conversionRate", "pendingDues"],
          ["Aaj kitne patients aaye?", "Is mahine conversion rate kya hai?", "Which counsellor converts best?", "Kitne patients ka paisa pending hai?", "How many appointments did not show up?"]),
        children: [
          sub("/clinic", "Overview", "Clinic and counselling at a glance.", { exact: true }),
          sub("/clinic/appointments", "Appointments", "Appointments booked and who came.", {
            assistant: ai("Appointments booked in the period and whether the patient came.",
              ["clinic.dayBoard", "patients.funnel", "patients.list"], ["appointments", "consulted", "notVisited"],
              ["Aaj kitne appointments hain?", "How many did not come this week?", "Branch-wise appointments this month", "Kal kitne log aaye the?"]),
          }),
          sub("/clinic/consultations", "Consultations", "Consultations and their outcome.", {
            assistant: ai("Consultations in the period and their outcome (converted or not).",
              ["clinic.consultationStats", "clinic.consultations", "patients.funnel"], ["consulted", "converted", "conversionRate"],
              ["Is mahine kitne consultations hue?", "Kitne consult ke baad convert hue?", "Conversion rate by branch", "Which consultations are still undecided?"]),
          }),
          sub("/clinic/counsellors", "Counsellors", "Each counsellor's conversions.", {
            assistant: ai("Counsellors: patients counselled, conversions and revenue per counsellor.",
              ["clinic.counsellors", "clinic.counsellor"], ["byCounsellor", "conversionRate"],
              ["Best counsellor this month?", "Kis counsellor ka conversion sabse kam hai?", "Counsellor-wise revenue", "Compare counsellors with last month"]),
            detail: EMPLOYEE_DETAIL("counselling", ["Iske counselled patients mein se kitne convert hue?"]),
          }),
          sub("/clinic/patients", "Patients", "Every patient, with status, package and dues.", {
            assistant: ai("Every patient: status, package, payments and dues, filtered by visit or added date.",
              ["patients.list", "patients.statusCounts", "patients.pendingDues"], ["newPatients", "converted", "pendingDues", "fullyPaid"],
              ["Is mahine kitne naye patients aaye?", "Patients with dues over ₹50,000", "Kitne patients surgery ke liye wait kar rahe hain?", "Status-wise patient count"]),
            detail: {
              record: "patient", title: "Patient file",
              assistant: ai("One patient's file: details, counselling, payments, surgery and timeline. Medical details and documents are not available to the assistant.",
                ["patients.details", "sales.patientRevenue"], ["pendingDues", "fullyPaid"],
                ["Is patient ne kitna pay kiya hai?", "Kitna paisa baaki hai?", "Summarise this patient's journey", "Who brought this patient and who counselled them?"]),
            },
          }),
          sub("/clinic/follow-ups", "Follow-ups", "Patients to call back.", {
            assistant: ai("Patients to call back: consulted but not converted, and bookings with no recent payment.",
              ["clinic.followUps"], ["notVisited"],
              ["Aaj kis kis ko call karna chahiye?", "Who has waited the longest?", "Kitni bookings mein 30 din se payment nahi aaya?", "Follow-ups by branch"]),
          }),
          sub("/clinic/dues", "Dues", "Patients who still owe money.", {
            assistant: ai("Patients who still owe money (dues since 1 Jan 2026), largest and oldest first.",
              ["clinic.duesAgeing", "clinic.dues", "patients.pendingDues", "finance.receivables"], ["pendingDues"],
              ["Top 10 patients jinka paisa pending hai", "Total dues kitne hain?", "Dues by branch", "Which dues have had no payment for 30+ days?"]),
          }),
        ],
      },
      {
        id: "surgery", label: "Surgery", href: "/owner/surgery", icon: Syringe, description: "OT schedule, surgeries done and the surgical team.",
        assistant: ai("Surgery Department overview: surgeries done, grafts, upcoming OT, patients waiting for a date and PRP sessions.",
          ["surgery.kpis", "surgery.schedule", "surgery.waiting", "surgery.teamMembers", "surgery.prpSessions"], ["surgeries", "waitingSurgery"],
          ["Is mahine kitni surgery hui?", "Kal ke OT mein kaun kaun hai?", "How many patients are waiting for a surgery date?", "Surgeries by doctor this month", "PRP sessions this month"]),
        children: [
          sub("/surgery", "Overview", "Surgery department at a glance.", { exact: true }),
          sub("/surgery/schedule", "OT schedule", "Surgeries by day, location and OT.", {
            assistant: ai("Surgeries by day, location and OT, past and future.",
              ["surgery.schedule"], ["surgeries"],
              ["Is hafte kitni surgery scheduled hain?", "Tomorrow's OT list", "Which surgeries have no doctor?", "Upcoming surgeries in Delhi"]),
          }),
          sub("/surgery/waiting", "Waiting for date", "Booked patients without a surgery date.", {
            assistant: ai("Patients who booked surgery but have no date yet (since 1 Jan 2026).",
              ["surgery.waiting"], ["waitingSurgery"],
              ["Kitne patients date ka wait kar rahe hain?", "Who has been waiting the longest?", "Waiting patients by branch", "Kitno ne poora paisa de diya hai?"]),
          }),
          sub("/surgery/done", "Surgeries done", "Surgeries done in the period.", {
            assistant: ai("Surgeries done in the period: technique, grafts, doctor and branch.",
              ["surgery.doneStats", "surgery.list", "surgery.kpis", "surgery.byGroup"], ["surgeries"],
              ["Is mahine kitni surgery hui?", "Average grafts per surgery", "Technique-wise surgeries", "Branch-wise surgeries vs last month"]),
          }),
          sub("/surgery/team", "Surgical team", "Doctors and technicians.", {
            assistant: ai("Doctors and technicians with the surgeries they did.",
              ["surgery.teamMembers", "surgery.memberDetail", "surgery.schedule"], ["surgeries"],
              ["Kis doctor ne sabse zyada surgery ki?", "Technician-wise surgeries", "Doctor-wise grafts this month", "Who is free this week?"]),
            detail: EMPLOYEE_DETAIL("surgery", ["Inhone is mahine kitni surgery ki?"]),
          }),
          sub("/surgery/aftercare", "Aftercare", "Post-surgery follow-ups.", {
            assistant: ai("Post-surgery aftercare: PRP sessions and follow-ups after surgery.",
              ["surgery.aftercare", "surgery.prpSessions"], ["surgeries"],
              ["Kitne PRP sessions unpaid hain?", "Kis patient ka PRP session record nahi hai?", "PRP sessions this month by branch", "Paid vs free PRP sessions"]),
          }),
          sub("/surgery/quality", "Photo quality", "AI photo review of closed cases.", {
            assistant: ai("AI photo review of closed cases (surgery from 1 Dec 2026): ratings by doctor and branch.",
              ["surgery.quality"], ["surgeries"],
              ["Average rating this month", "Kis doctor ki rating sabse acchi hai?", "Low-rated cases", "Ratings by branch"]),
          }),
        ],
      },
      {
        id: "marketing", label: "Marketing", href: "/owner/marketing", icon: Megaphone, description: "Campaigns, leads, ad spend and enquiries.",
        assistant: ai("Marketing overview: ad spend, leads, cost per lead, patients and revenue from campaigns (ROAS), Meta vs Google.",
          ["marketing.kpis", "marketing.campaigns", "marketing.platforms", "marketing.byGroup"], ["revenue", "appointments"],
          ["Is mahine ad spend kitna hua?", "ROAS kitna hai is period ka?", "Meta vs Google this month", "Best campaign by revenue", "Cost per lead this week"]),
        children: [
          sub("/marketing", "Overview", "Marketing at a glance.", { exact: true }),
          sub("/marketing/campaigns", "Campaigns", "Every campaign and its return.", {
            assistant: ai("Every campaign: spend, leads, patients, revenue and ROAS.",
              ["marketing.campaigns", "marketing.kpis"], ["revenue"],
              ["Top 5 campaigns by ROAS", "Kaunse campaign mein paisa waste ho raha hai?", "Campaigns with spend but no patients", "Campaign-wise leads this month"]),
            detail: {
              record: "campaign", title: "Campaign",
              assistant: ai("One campaign's 360: spend, leads, patients, revenue and ROAS over time.",
                ["marketing.campaignDetail", "marketing.campaignLeads", "marketing.kpis"], ["revenue"],
                ["Is campaign ka ROAS kya hai?", "Is campaign se kitne patients aaye?", "Leads of this campaign that converted", "Should I keep running this campaign?"]),
            },
          }),
          sub("/marketing/leads", "Leads", "Leads from Meta and Google ads.", {
            assistant: ai("Campaign leads from Meta and Google ads, and what happened to each.",
              ["marketing.campaignLeads", "marketing.kpis"], ["appointments", "converted"],
              ["Aaj kitni leads aayi?", "Leads that became patients this month", "Kitni leads pe abhi tak call nahi hua?", "Leads by platform"]),
            detail: {
              record: "lead", title: "Lead",
              assistant: ai("One lead: source, campaign and what happened to it.",
                ["marketing.leadDetail", "marketing.campaignLeads"], ["appointments"],
                ["Yeh lead kahan se aayi?", "Did this lead become a patient?", "Is lead ka status kya hai?"]),
            },
          }),
          sub("/marketing/spend", "Ad spend", "Money spent on ads.", {
            assistant: ai("Money spent on ads by day, platform and campaign.",
              ["marketing.spendMatrix", "marketing.reconciliation", "marketing.kpis", "marketing.byGroup"], [],
              ["Is mahine kitna kharch hua ads pe?", "Daily spend last 7 days", "Spend by platform", "Spend vs last month"]),
          }),
          sub("/marketing/uploads", "Uploads", "Campaign lead uploads.", {
            assistant: ai("Campaign lead files uploaded, and when. Spend is entered on Ad spend.",
              ["marketing.kpis"], [],
              ["Last upload kab hua tha?", "Which days are missing spend data?", "Uploads this month"]),
          }),
          sub("/marketing/platforms", "Meta vs Google", "Platforms compared.", {
            assistant: ai("Meta and Google side by side: spend, leads, patients, revenue and ROAS.",
              ["marketing.platforms", "marketing.byGroup", "marketing.kpis"], ["revenue"],
              ["Meta ya Google, kaunsa better hai?", "Cost per lead on each platform", "ROAS by platform this month", "Platform trend vs last month"]),
          }),
          sub("/marketing/enquiries", "Website enquiries", "Enquiries from the website.", {
            assistant: ai("Enquiries from the website and what happened to them.",
              ["salesOrg.leads", "marketing.crmLeads"], ["appointments"],
              ["Is hafte website se kitni enquiries aayi?", "Enquiries that became appointments", "Enquiries by page or source", "Unanswered enquiries"]),
          }),
        ],
      },
      {
        id: "finance", label: "Finance", href: "/owner/finance", icon: Wallet, description: "Revenue, books, accounts, dues and expenses.",
        assistant: ai("Finance overview: money earned, cash collected, profit from the books, cash and bank, receivables, payables and expenses.",
          ["finance.overview", "finance.kpis", "finance.pnl", "finance.cashBank", "finance.attention"], ["revenue", "cashCollected", "profit", "expensesBooks"],
          ["Is mahine profit kitna hai?", "Cash aur bank mein abhi kitna hai?", "Biggest expenses this month", "Kitna paisa lena baaki hai?", "Payables due this week"]),
        children: [
          sub("/finance", "Overview", "Finance at a glance.", { exact: true }),
          sub("/finance/revenue", "Revenue", "Money earned, by branch, agent, category and method.", {
            assistant: ai("Revenue: money earned in the period, split by branch, agent, counsellor, category, procedure and payment method, with every payment listed.",
              ["sales.kpis", "sales.byGroup", "sales.topDays", "sales.agentLeaderboard"], ["revenue", "cashCollected", "throughFinance", "directClinic", "unattributed"],
              ["Yeh total kitna hai?", "Best day this month", "Category-wise revenue", "Kitna paisa Bajaj/Fibe se aaya?", "Payment method split"]),
          }),
          sub("/finance/transactions", "Transactions", "Every finance entry.", {
            assistant: ai("Every finance entry in the books: payments in, expenses, transfers, with who entered it.",
              ["finance.transactions", "finance.transactionDetail"], ["moneyIn", "moneyOut"],
              ["Aaj kitni entries hui?", "Biggest transactions this week", "Entries with no account", "Kis ne sabse zyada entries ki?"]),
            detail: {
              record: "transaction", title: "Entry",
              assistant: ai("One finance entry: amount, account, method, patient or vendor, and its history.",
                ["finance.transactionDetail", "finance.transactions"], ["moneyIn", "moneyOut"],
                ["Yeh entry kis ne ki?", "Is this entry settled?", "Related entries for the same patient"]),
            },
          }),
          sub("/finance/close-book", "Close book", "Profit and loss from the books.", {
            assistant: ai("Close book: profit and loss from the books for the period (income, expenses by head, profit and margin).",
              ["finance.closeBookOverview", "finance.pnl", "finance.pnlHead", "finance.balanceSheet", "finance.cashFlow", "finance.periodStatus", "finance.reconciliation"], ["income", "expensesBooks", "profit", "margin"],
              ["Is mahine ka P&L batao", "Margin kitna hai?", "Which expense head grew most?", "Profit vs last month"]),
          }),
          sub("/finance/accounts", "Accounts", "Account balances and ledgers.", {
            assistant: ai("Account balances (cash, banks, Bajaj/Fibe) and their movement.",
              ["finance.accountsList", "finance.cashBank"], ["moneyIn", "moneyOut"],
              ["Har account mein kitna balance hai?", "Cash in hand right now", "Which account moved most this week?", "Bajaj/Fibe balance"]),
            detail: {
              record: "account", title: "Ledger",
              assistant: ai("One account's ledger: opening balance, every entry in and out, closing balance.",
                ["finance.accountLedger", "finance.accountSeries"], ["moneyIn", "moneyOut"],
                ["Is account mein kya aaya gaya?", "Biggest entries this month", "Why did the balance drop?"]),
            },
          }),
          sub("/finance/receivables", "Receivables", "Money owed to the business.", {
            assistant: ai("Receivables: money owed to the business, by purpose and age.",
              ["finance.receivableList", "finance.receivables", "patients.pendingDues"], ["pendingDues"],
              ["Kitna paisa lena baaki hai?", "Oldest receivables", "Receivables by purpose", "Who owes the most?"]),
            detail: {
              record: "receivable", title: "Receivable",
              assistant: ai("One receivable: amount, received so far, what is left and its history.",
                ["finance.receivableDetail"], ["pendingDues"],
                ["Kitna aaya, kitna baaki?", "When was the last payment?", "Summarise this receivable"]),
            },
          }),
          sub("/finance/payables", "Payables", "Money the business owes.", {
            assistant: ai("Payables: money the business owes (salary, incentives, vendors, commissions), with due dates.",
              ["finance.payableList", "finance.payables", "team.payroll"], [],
              ["Sabse purana overdue kaunsa hai?", "Payables due this week", "Kitni salary pending hai?", "Payables by group"]),
            detail: {
              record: "payable", title: "Payable",
              assistant: ai("One payable: amount, paid so far, advances settled against it, and its history.",
                ["finance.payableDetail"], [],
                ["Kitna pay hua, kitna baaki?", "Is it overdue?", "Summarise this payable"]),
            },
          }),
          sub("/finance/expenses", "Expenses", "Expenses by head and branch.", {
            assistant: ai("Expenses by head, sub-type, branch and method, with every entry.",
              ["finance.expenseTree", "finance.expenses", "finance.expenseList"], ["expensesBooks", "expenses"],
              ["Is mahine sabse bada kharcha kya tha?", "Expenses by head", "Kharcha last month se zyada kyun hai?", "Branch-wise expenses"]),
          }),
          sub("/finance/loans", "Loans & advances", "Loans taken and advances given.", {
            assistant: ai("Loans taken and advances given (staff and vendors), and what is still open.",
              ["finance.loansFinanceCompanies", "finance.advances", "finance.borrowings", "finance.advancesLoans"], [],
              ["Kitne loans chal rahe hain?", "Open staff advances", "Who has the biggest advance?", "EMI due this month"]),
          }),
          sub("/finance/suspense", "Suspense", "Entries waiting to be sorted.", {
            assistant: ai("Suspense: entries waiting to be matched to a patient, vendor or head.",
              ["finance.suspense"], [],
              ["Suspense mein kitna paisa pada hai?", "Oldest suspense entries", "Who needs to clear them?"]),
          }),
          sub("/finance/vendors", "Vendors", "Vendors and what is owed to them.", {
            assistant: ai("Vendors: purchases, payments and what is still owed to each.",
              ["finance.vendors", "finance.expenses"], [],
              ["Kis vendor ka sabse zyada dena hai?", "Payments to vendors this month", "Top vendors by spend"]),
            detail: {
              record: "vendor", title: "Vendor",
              assistant: ai("One vendor: purchases, payments, what is owed and history.",
                ["finance.vendorDetail"], [],
                ["Is vendor ka kitna dena hai?", "Last payment to this vendor", "Spend with this vendor this year"]),
            },
          }),
          sub("/finance/books", "Ryan vs La Dolce", "The two books side by side.", {
            assistant: ai("Ryan Medihub and La Dolce books side by side: income, expenses, profit; inter-company dues.",
              ["finance.books", "finance.booksCompare"], ["income", "profit"],
              ["Dono books ka profit compare karo", "La Dolce ka is mahine revenue", "Inter-company due kitna hai?"]),
          }),
          sub("/finance/audit", "Audit", "Who changed what in the books.", {
            assistant: ai("Audit: who created, changed or deleted finance entries, and when.",
              ["finance.audit"], [],
              ["Aaj kis ne kya change kiya?", "Deleted entries this week", "Back-dated entries this month"]),
          }),
        ],
      },
      {
        id: "collab", label: "Collab", href: "/owner/collab", icon: Handshake, ryanOnly: true, description: "Collab clinics, their cases and settlements.",
        assistant: ai("Collab overview: partner clinics in other cities, their cases, money and settlements.",
          ["collab.kpis", "collab.byClinic", "collab.clinicDetail", "collab.cases", "collab.settlements"], [],
          ["Sabse zyada cases kis clinic se aaye?", "Collab revenue this month", "Kitna settlement baaki hai?", "Open cases by clinic"]),
        children: [
          sub("/collab", "Overview", "Collab clinics at a glance.", { exact: true }),
          sub("/collab/clinics", "Clinics", "Every collab city.", {
            assistant: ai("Every collab city: cases, money and what is settled.",
              ["collab.byClinic", "collab.clinicDetail"], [],
              ["Best collab clinic this month", "Kis clinic ka settlement pending hai?", "Clinic-wise cases"]),
            detail: {
              record: "collabClinic", title: "Clinic",
              assistant: ai("One collab clinic: its cases, money and settlements.",
                ["collab.clinicDetail", "collab.balanceStatement", "collab.cases", "collab.settlements", "patients.list"], [],
                ["Is clinic se kitne cases aaye?", "Is clinic ka kitna settle hona baaki hai?", "Open cases of this clinic"]),
            },
          }),
          sub("/collab/cases", "Cases", "Cases from collab clinics.", {
            assistant: ai("Cases from collab clinics with status and amounts.",
              ["collab.cases", "collab.caseDetail"], [],
              ["Kitne cases open hain?", "Cases this month by clinic", "Oldest open cases"]),
          }),
          sub("/collab/settlements", "Settlements", "What is settled with each clinic.", {
            assistant: ai("Settlements with collab clinics: amounts and dates.",
              ["collab.settlements"], [],
              ["Is mahine kitna settle hua?", "Last settlement per clinic", "Pending settlements"]),
          }),
        ],
      },
      {
        id: "people", label: "HR & People", href: "/owner/people", icon: IdCard, description: "Staff, hiring, onboarding and payroll.",
        assistant: ai("HR & People overview: candidates, selections, onboarding, joiners and exits, and staff now.",
          ["hr.kpis", "hr.byGroup", "hr.onboarding", "team.headcount", "team.payroll"], ["joined"],
          ["Is mahine kitne log join hue?", "Kitne candidates select hue?", "Onboardings stuck on documents", "Staff count by department"]),
        children: [
          sub("/people", "Overview", "Hiring, onboarding and joiners.", { exact: true }),
          sub("/people/staff", "Staff directory", "Every staff member and their numbers.", {
            assistant: ai("Every staff member with role, branch, joining date and their numbers.",
              ["team.list", "team.headcount", "team.performance"], ["joined"],
              ["Total active staff kitne hain?", "Staff by branch", "Who joined this month?", "Kaun sabse purana employee hai?"]),
            detail: EMPLOYEE_DETAIL("overview"),
          }),
          sub("/people/hiring", "Hiring", "Candidates and selections.", {
            assistant: ai("Hiring: candidates by position and status.",
              ["hr.pipeline", "hr.candidates", "hr.byGroup"], [],
              ["Is mahine kitne candidates aaye?", "Selected but not joined", "Candidates by position"]),
            detail: {
              record: "candidate", title: "Candidate",
              assistant: ai("One candidate: position, interview status and onboarding.",
                ["hr.candidateDetail"], [],
                ["Is candidate ka status kya hai?", "When did they interview?", "Documents pending?"]),
            },
          }),
          sub("/people/onboarding", "Onboarding", "Onboardings and pending documents.", {
            assistant: ai("Onboardings: documents pending, under review and done.",
              ["hr.onboarding"], [],
              ["Kitne onboardings documents pe ruke hain?", "Oldest pending onboarding", "Onboardings done this month"]),
          }),
          sub("/people/joiners", "Joiners & exits", "Who joined and who left.", {
            assistant: ai("Joiners and exits in the period.",
              ["hr.joiners", "hr.exits", "hr.kpis"], ["joined"],
              ["Is mahine kitne join hue aur kitne gaye?", "Joiners by branch", "Exits this quarter"]),
          }),
          sub("/people/payroll", "Payroll", "Salary raised and paid.", {
            assistant: ai("Payroll: salary and incentives raised and paid per month.",
              ["team.payroll", "team.incentives"], [],
              ["Is mahine ki salary kitni pending hai?", "Total salary bill", "Kis ki salary abhi tak nahi gayi?"]),
          }),
        ],
      },
      {
        id: "inventory", label: "Inventory", href: "/owner/inventory", icon: Boxes, description: "Stock, expiry and medicine sales.",
        assistant: ai("Inventory overview: stock value, low and out-of-stock items, expiry and medicine sales.",
          ["inventory.kpis", "inventory.expiry", "inventory.list", "inventory.medicineSales"], [],
          ["Kya expire hone wala hai?", "Out of stock items", "Medicine sales this month", "Stock value by location"]),
        children: [
          sub("/inventory", "Overview", "Inventory at a glance.", { exact: true }),
          sub("/inventory/stock", "Stock", "Every item in stock.", {
            assistant: ai("Every item in stock with quantity, value and location.",
              ["inventory.list", "inventory.kpis"], [],
              ["Kaunse items kam hain?", "Highest value items", "Stock by location"]),
            detail: {
              record: "stock", title: "Stock item",
              assistant: ai("One stock item: quantity, batches, expiry and movement.",
                ["inventory.stockDetail"], [],
                ["Iska kitna stock bacha hai?", "When does it expire?", "How fast is it used?"]),
            },
          }),
          sub("/inventory/expiry", "Expiry", "Items close to expiry.", {
            assistant: ai("Items close to expiry or expired.",
              ["inventory.expiry", "inventory.list"], [],
              ["30 din mein kya expire hoga?", "Already expired items", "Value at risk from expiry"]),
          }),
          sub("/inventory/sales", "Medicine sales", "Medicines sold to patients.", {
            assistant: ai("Medicines sold to patients by item and branch.",
              ["inventory.medicineSales"], ["revenue"],
              ["Is mahine sabse zyada kya bika?", "Medicine sales by branch", "Medicine revenue vs last month"]),
          }),
        ],
      },
    ],
  },
  {
    title: "Tools",
    items: [
      {
        id: "alerts", label: "Alerts", href: "/owner/alerts", icon: Bell, description: "Everything that needs attention.",
        assistant: ai("Alerts: everything that needs attention across departments (patients stuck, money leaking, data not entered, people falling behind), with open / snoozed / resolved state.",
          ["alerts.list", "finance.attention"], [],
          ["Aaj kya dekhna zaroori hai?", "Most urgent issues", "Which department has the most problems?"]),
      },
      {
        id: "assistant", label: "AI Assistant", href: "/owner/assistant", icon: Sparkles, description: "Ask about the business in plain words.",
        assistant: ai("The full AI assistant page.", [], [], ["What can you answer?", "Aaj ki sales kitni hai?", "Last 7 days agent-wise sales"]),
      },
      {
        id: "downloads", label: "Downloads", href: "/owner/downloads", icon: FileDown, description: "Excel files of every list.",
        assistant: ai("Downloads: Excel files of every list in the panel.", [], [],
          ["Is mahine ki saari sales ki Excel do", "Which downloads are available?", "Patient list with dues as Excel"]),
      },
      {
        id: "settings", label: "Settings", href: "/owner/settings", icon: Settings, description: "Targets and alert rules.",
        assistant: ai("Settings: monthly targets (company, branches, team leaders, agents, counsellors) and the limits each alert rule uses.", ["targets.list", "alerts.list"], ["pace"],
          ["Is mahine ke targets kitne poore hue?", "Which agents are behind target?", "What targets can I set?", "How do alerts work?"]),
      },
    ],
  },
];

const visible = (list = []) => list.filter((n) => !n.hidden);

// The tree without hidden entries.
export const navSections = () => NAV.map((s) => ({ ...s, items: visible(s.items).map((i) => ({ ...i, children: i.children && visible(i.children) })) }));

const within = (pathname, href) => pathname === href || pathname.startsWith(href + "/");

// Every entry (items and their children), hidden ones included.
export const allNavEntries = () => NAV.flatMap((s) => s.items.flatMap((i) => [i, ...(i.children || [])]));

/*
 * { dept, page, detail } owning pathname: the deepest match. page is the sub-page (or the item itself);
 * detail is page.detail when the path is one segment below a page that has record pages.
 */
export function findNav(pathname = "") {
  let best = null;
  for (const s of NAV) {
    for (const i of s.items) {
      for (const n of [i, ...(i.children || [])]) {
        if (within(pathname, n.href) && (!best || n.href.length > best.page.href.length)) best = { dept: i, page: n };
      }
    }
  }
  if (!best) return null;
  const rest = pathname.slice(best.page.href.length).split("/").filter(Boolean);
  // "Overview" children share the department's href; their assistant block is the department's.
  const assistant = best.page.assistant || (best.page.href === best.dept.href ? best.dept.assistant : null);
  return { ...best, assistant, detail: rest.length === 1 && best.page.detail ? best.page.detail : null, extra: rest };
}
