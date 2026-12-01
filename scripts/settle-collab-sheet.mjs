// ===========================================================================
// scripts/settle-collab-sheet.mjs   —   SINGLE FILE (data + logic sab isi mein)
//
// November collab sheet (employees ki saari patient entries) CRM ke saath
// merge + settle karta hai. Har patient (phone number) ke liye:
//
//   1. PATIENT     phone se dhundho → nahi mila toh banao; mila toh khali
//                  fields bharo (branch, visit date, purpose, reference/
//                  employee, package, remarks). Naam/branch alag → report.
//   2. CASE        converted patient ka CollabCase → nahi hai toh banao; hai
//                  aur package / partner share alag → revise (sirf jab tak
//                  case crystallise nahi hua).
//   3. COLLECTIONS sheet ki har RECEIVED row (RYAN = US, PARTNER/CLINIC =
//                  CLINIC) + PRIOR_COLLECTIONS (pichhle mahine ki booking).
//                  CRM mein pehle se ho (marker ya same amount + same
//                  collector) → skip. Loan charges (package − net) aakhri
//                  nayi collection pe discount banke lagte hain.
//   4. SETTLEMENT  PAID IN → THEY_PAID, PAID OUT → WE_PAID, case ke
//                  receivable / payable ke against.
//
// SHEET HI FINAL HAI: CRM mein kuch bhi alag ho (amount, collector, discount,
// package, share, clinic, duplicate case) → case sheet ke hisaab se REBUILD:
// November ki CRM entries app ke reverseTransaction se reverse (delete nahi),
// case ke settlements app jaisa delete (DeleteLog ke saath), duplicate case
// cancel, phir sheet ki collections + settlements fresh. Pichhle mahine ki CRM
// entries rehti hain (jab tak PRIOR_COLLECTIONS unse alag na kahe).
//
// NOVEMBER SE PEHLE KE CASES (sheet mein nahi): open payable/receivable ka
// settlement --pre-nov-date (default 31-10-2026) pe book + status SETTLED.
// --pre-nov=status → sirf status, --pre-nov=off → kuch nahi.
//
// Accounting khud nahi karta — CRM ka apna engine (collabDerivation:
// createCollabCaseAtomic, recordCollabCollectionAtomic) receivable,
// crystallisation, payable banata hai. Settlement wahi karta hai jo
// /api/collab-settlement/settlements/create karta hai, ek DB transaction mein.
//
// SAFETY
//   • Default DRY RUN — kuch nahi likhta, sirf plan + report.
//   • --commit ke saath --confirm=SETTLE_COLLAB_SHEET zaroori.
//   • DB name check (default "test", --expect-db se badlo).
//   • Jiska hisaab sheet vs CRM match nahi karta (books ka baaki ≠ sheet ka
//     pending, discount ulta, clinic alag…) uska FINANCE nahi chhedta →
//     REVIEW. Patient phir bhi ban/update ho jata hai. Kuch delete nahi karta.
//   • Idempotent: har collection/settlement pe marker (NOVSHEET-R<row>).
//     Dobara chalao → jo ho chuka skip.
//   • JSON + CSV report scripts/reports/ mein.
//
// RUN (project root se — koi --import flag nahi chahiye)
//   node --env-file=.env scripts/settle-collab-sheet.mjs --upi-account="ICICI Medihub" --settle-account="HDFC Medihub"
//   node --env-file=.env scripts/settle-collab-sheet.mjs --upi-account="ICICI Medihub" --settle-account="HDFC Medihub" \
//        --commit --confirm=SETTLE_COLLAB_SHEET
//
// FLAGS
//   --upi-account="<Account>"       Ryan ki UPI collection ka account (furtherMode)
//   --upi-receipt-mode="<Mode>"     UPI ka receiptMode (optional)
//   --cash-account="Cash Book"      Ryan ki cash collection ka account
//   --settle-mode=banking           Settlement method (upi|cash|card|banking|other)
//   --settle-account="<Account>"    Settlement kis account se/mein (furtherMode)
//   --procedure="Sapphire FUE"      Naye case ka procedure (PRP rows pe "PRP" khud)
//   --map-branch=JAMSHEDPUR:Ranchi  Location → collab branch (kai baar de sakte ho)
//   --only-phone=9876543210         Sirf ek patient
//   --tag=NOVSHEET                  Marker prefix (har mahine alag)
//   --no-surgery-date               SURGERY DONE pe surgeryDate set mat karo
//   --no-sheets-webhook             Google Sheets entries webhook band
//   --expect-db=test                Commit sirf isi DB pe
//   --verbose                       Har patient ki poori detail (notes bhi)
//   --pre-nov=settle|status|off     November se pehle ke cases (default settle)
//   --pre-nov-date=31-10-2026       Un settlements ki date
// ===========================================================================

import { register } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { COLLAB_BRANCHES } from "../src/lib/branches.js";
import { normalizePhone } from "../src/lib/phone.js";

// ---------------------------------------------------------------------------
// "@/..." imports ke liye loader hooks (isi file mein). App modules neeche
// dynamic import se aate hain, register ke baad.
//   • "@/x" → src/x, extensionless → .js / index.js
//   • "next/server" → stub (script mein request scope nahi; after() tasks
//     globalThis.__afterTasks mein jaate hain, end mein await hote hain)
// ---------------------------------------------------------------------------
const HOOKS_SOURCE = `
let SRC = "";
export async function initialize(data) { SRC = data.src; }
const STUB = "data:text/javascript," + encodeURIComponent(\`
const pending = (globalThis.__afterTasks ||= []);
export function after(task) {
  const p = typeof task === "function" ? Promise.resolve().then(task) : Promise.resolve(task);
  pending.push(p.catch(() => {}));
}
export const NextResponse = { json: (body, init) => ({ body, init }) };
\`);
const RETRY = new Set(["ERR_MODULE_NOT_FOUND", "ERR_UNSUPPORTED_DIR_IMPORT"]);
async function withExt(spec, ctx, next) {
  let last;
  for (const c of [spec, spec + ".js", spec + ".mjs", spec + "/index.js"]) {
    try { return await next(c, ctx); } catch (e) { last = e; if (!RETRY.has(e && e.code)) throw e; }
  }
  throw last;
}
export async function resolve(spec, ctx, next) {
  if (spec === "next/server") return { url: STUB, shortCircuit: true };
  if (spec.startsWith("@/")) return withExt(new URL(spec.slice(2), SRC).href, ctx, next);
  if ((spec.startsWith("./") || spec.startsWith("../")) && ctx.parentURL && ctx.parentURL.startsWith(SRC)) {
    return withExt(spec, ctx, next);
  }
  return next(spec, ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(HOOKS_SOURCE), import.meta.url, {
  data: { src: new URL("../src/", import.meta.url).href },
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");

// ===========================================================================
// PRIOR_COLLECTIONS — pichhle mahine ki booking jo is sheet mein nahi par
// REMARKS mein likhi hai. Key = us patient ki sheet row number.
// Sirf tab lagti hai jab CRM mein pehle se nahi hai (same amount + collector
// mila toh skip). collectedBy: "CLINIC" (partner ne li) / "US" (Ryan ne li —
// tab method zaroori: cash | upi | bajaj_loan | fibe_loan).
// ===========================================================================
const PRIOR_COLLECTIONS = {
  // ARVIND — "10k booking amount paid at clinic last month."
  // Clinic ke paas 35k + 10k = 45k, share 25k rakhega → PAY IN 20k ✔ sheet se match
  5: { amount: 10000, collectedBy: "CLINIC", mode: "cash", date: "31-10-2026" },

  // MERAJ ANSARI — "Booking amount 5k paid last month"
  // Clinic ke paas 40k + 5k = 45k, share 20k rakhega → PAY IN 25k ✔ sheet se match
  8: { amount: 5000, collectedBy: "CLINIC", mode: "upi", date: "31-10-2026" },

  // Danish Akhtar — "5K Booking amount paid in October"
  // PAY OUT 25k (= poora partner share) → booking Ryan ke paas aayi thi.
  // Method pata nahi — bharo (cash / upi) warna REVIEW mein rahega.
  189: { amount: 5000, collectedBy: "US", method: null, date: "31-10-2026" },
};

// ===========================================================================
// SHEET DATA — NOVEMBER_COLLAB_SHEET (273 rows). Dates DD-MM-YYYY (Excel ki
// ulti padhi hui dates — 11 Jan → 1 Nov — pehle hi theek kar di hain).
// ===========================================================================
const SHEET_ROWS = [
  {"row": 2, "name": "IRFAN", "date": "01-11-2026", "phone": "8949660911", "purpose": "CONSULT", "refName": "BHUMIKA YADAV", "team": "MEENAKSHI", "location": "JAIPUR", "pkg": 50000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "FIBE", "receivable": 44218, "received": 44218, "pending": 0, "paidTo": "RYAN", "surgery": "DONE", "partnerShare": 20000, "ryanShare": 24218, "payIn": null, "paidIn": null, "payOut": 20000, "paidOut": 20000, "balance": null, "remarks": "Loan Done"},
  {"row": 3, "name": "SUJEET ROY", "date": "01-11-2026", "phone": "9937323137", "purpose": "CONSULT", "refName": "SAKSHI", "team": "ROHIT", "location": "RANCHI", "pkg": 63000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 4, "name": "PARITOSH PARAMANIK", "date": "01-11-2026", "phone": "9937323137", "purpose": "CONSULT", "refName": "SAKSHI", "team": "ROHIT", "location": "RANCHI", "pkg": 74000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 5, "name": "ARVIND", "date": "01-11-2026", "phone": "7049534341", "purpose": "SURGERY", "refName": "ANMOL", "team": "MEENAKSHI", "location": "BHOPAL", "pkg": 45000, "converted": "YES", "paymentMode": "CASH", "loanBy": null, "receivable": 35000, "received": 35000, "pending": 0, "paidTo": "PARTNER", "surgery": "DONE", "partnerShare": 25000, "ryanShare": 20000, "payIn": 20000, "paidIn": 20000, "payOut": null, "paidOut": null, "balance": null, "remarks": "10k booking amount paid at clinic last month."},
  {"row": 6, "name": "VIVEK MARRAGE", "date": "01-11-2026", "phone": "8770118669", "purpose": "CONSULT", "refName": "TANIYA", "team": "MANISHA", "location": "BHOPAL", "pkg": 55000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Patient ne bola hai ki Diwali ke bad pura cash me hi Ht karwa lenge"},
  {"row": 7, "name": "ABHISHEK", "date": "01-11-2026", "phone": "7017367940", "purpose": "CONSULT", "refName": "RAKHI", "team": "MEENAKSHI", "location": "DEHRADUN", "pkg": 55000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 8, "name": "MERAJ ANSARI", "date": "01-11-2026", "phone": "8709185951", "purpose": "SURGERY", "refName": "RISHAB", "team": "BHARAT SIR", "location": "PATNA", "pkg": 45000, "converted": "YES", "paymentMode": "UPI", "loanBy": null, "receivable": 40000, "received": 40000, "pending": 0, "paidTo": "PARTNER", "surgery": "DONE", "partnerShare": 20000, "ryanShare": 25000, "payIn": 25000, "paidIn": 25000, "payOut": null, "paidOut": null, "balance": null, "remarks": "Booking amount 5k paid last month"},
  {"row": 9, "name": "PRADEEP", "date": "01-11-2026", "phone": "9753774096", "purpose": "CONSULT", "refName": "AJAY", "team": "MANISHA", "location": "PUNE", "pkg": 55000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Plan February"},
  {"row": 10, "name": "SANATNA LUBUN", "date": "01-11-2026", "phone": "9508542687", "purpose": "CONSULT", "refName": "PREETI SINGH", "team": "MANISHA", "location": "RANCHI", "pkg": 60000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "He will visit tomorrow. Today dr is not available."},
  {"row": 11, "name": "MANISH", "date": "01-11-2026", "phone": "8250707028", "purpose": "CONSULT", "refName": "TANNUSHREE", "team": "MUSKAN", "location": "KOLKATA", "pkg": 70000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Sir pt ko bhot convince Kiya maine ki ajj process krwa le but pt bole abhi nhi mai Tuesday ko confirm karunga PKG 70k approval from fibe"},
  {"row": 12, "name": "SHIVANSH", "date": "01-11-2026", "phone": "7067864104", "purpose": "CONSULT", "refName": "PRATIKSHA", "team": "MANISHA", "location": "BHOPAL", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Patient ko 50k packege diya hai patient abhi bas consalt krne aaye the ab ghar jake btayege"},
  {"row": 13, "name": "SAJAN KUMAR", "date": "01-11-2026", "phone": "8629866571", "purpose": "COSNULT", "refName": "ANMOL", "team": "MEENAKSHI", "location": "CHANDIGARH", "pkg": 45000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "FIBE", "receivable": 39796, "received": 39796, "pending": 0, "paidTo": "RYAN", "surgery": "DONE", "partnerShare": 26000, "ryanShare": 13796, "payIn": null, "paidIn": null, "payOut": 26000, "paidOut": 25000, "balance": null, "remarks": "Loan Done"},
  {"row": 14, "name": "MOJAFFAR", "date": "01-11-2026", "phone": "8101980655", "purpose": "CONSULT", "refName": "ANAMIKA KUMARI", "team": "MEENAKSHI", "location": "KOLKATA", "pkg": 55000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Pt interested h budget ko leke issue tha inka tho maine bola ki ap ajj process krwa lijiye mai kmm krwa dungi sir PKG 55k boli hun but pt process krwane ke liye agree nhi h but approval check Krna tha inhe nov ke end mai surgery ka sochRahe h. Plan in December."},
  {"row": 15, "name": "RIYAN", "date": "01-11-2026", "phone": "8517867862", "purpose": "CONSULT", "refName": "ANJALI SINGH", "team": "CORE TEAM", "location": "INDORE", "pkg": 55000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "55k pkg diya pt nahi aaye the unki sister aai thi sabhi cheeze acche se explain kr di he."},
  {"row": 16, "name": "SUDHIR", "date": "01-11-2026", "phone": "6006440696", "purpose": "CONSULT", "refName": "MAMTA", "team": "MANISHA", "location": "JAMMU", "pkg": 45000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "They are interested and will visit personally to make the bookings. They will discuss the discount directly with you."},
  {"row": 17, "name": "SANDEEP", "date": "01-11-2026", "phone": "6006440696", "purpose": "CONSULT", "refName": "MAMTA", "team": "MANISHA", "location": "JAMMU", "pkg": 38000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "They are interested and will visit personally to make the bookings. They will discuss the discount directly with you."},
  {"row": 18, "name": "AJAY", "date": "01-11-2026", "phone": "6006440696", "purpose": "CONSULT", "refName": "MAMTA", "team": "MANISHA", "location": "JAMMU", "pkg": 38000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "They are interested and will visit personally to make the bookings. They will discuss the discount directly with you."},
  {"row": 19, "name": "VIKASH", "date": "01-11-2026", "phone": "9630329178", "purpose": "CONSULT", "refName": "VINEET", "team": "MANISHA", "location": "INDORE", "pkg": 55000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Thodha soch ke bataenge."},
  {"row": 20, "name": "NARENDRA KASHYAP", "date": "01-11-2026", "phone": "9926815705", "purpose": "CONSULT", "refName": "DISHA", "team": "MEENAKSHI", "location": "INDORE", "pkg": 45000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Wanted pkg in 40k"},
  {"row": 21, "name": "XAVIER BURH", "date": "01-11-2026", "phone": "8249110891", "purpose": "CONSULT", "refName": "SHIVAM", "team": "MANISHA", "location": "BANGALORE", "pkg": 60000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "FIBE", "receivable": 53061, "received": 53061, "pending": 0, "paidTo": "RYAN", "surgery": "DONE", "partnerShare": 25000, "ryanShare": 28061, "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": 25000, "balance": null, "remarks": "Loan Done"},
  {"row": 22, "name": "SAIFUL RAHMAN", "date": "01-11-2026", "phone": "9330184260", "purpose": "CONSULT+LOAN", "refName": "PRATIKSHA", "team": "MANISHA", "location": "KOLKATA", "pkg": 50000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "BAJAJ", "receivable": 43510, "received": 43510, "pending": 0, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": 20000, "ryanShare": 23510, "payIn": null, "paidIn": null, "payOut": 20000, "paidOut": null, "balance": null, "remarks": "Loan Done"},
  {"row": 23, "name": "DALAPAT", "date": "01-11-2026", "phone": "8003004437", "purpose": "CONSULT+LOAN", "refName": "ABHIJEET", "team": "MANISHA", "location": "AHEMDABAD", "pkg": 40000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "BAJAJ", "receivable": 33771, "received": 33771, "pending": 0, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": 26800, "ryanShare": 6971, "payIn": null, "paidIn": null, "payOut": 26800, "paidOut": null, "balance": null, "remarks": "Loan Done"},
  {"row": 24, "name": "ADIL", "date": "01-11-2026", "phone": "9504447864", "purpose": "CONSULT", "refName": "SUDHA SHARMA", "team": "MEENAKSHI", "location": "PATNA", "pkg": 45000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 25, "name": "KARAN", "date": "02-11-2026", "phone": "9694915316", "purpose": "CONSULT", "refName": "MUSKAN SAHU", "team": "ROHIT", "location": "AHEMDABAD", "pkg": 60000, "converted": "YES", "paymentMode": "LOAN+CASH", "loanBy": "BAJAJ", "receivable": 50402, "received": 50402, "pending": 0, "paidTo": "PARTNER", "surgery": "PENDING", "partnerShare": 26800, "ryanShare": 23602, "payIn": 23602, "paidIn": 23602, "payOut": null, "paidOut": null, "balance": null, "remarks": "Surgery postponed because of severe scalp infection"},
  {"row": 26, "name": "SHOAIB", "date": "02-11-2026", "phone": "8866230483", "purpose": "CONSULT", "refName": "LOVELY", "team": "BHARAT SIR", "location": "AHEMDABAD", "pkg": 60000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 27, "name": "MANISH", "date": "02-11-2026", "phone": "8250707028", "purpose": "CONSULT", "refName": "TANNUSHREE", "team": "MUSKAN", "location": "KOLKATA", "pkg": 55000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "FIBE", "receivable": 48639, "received": 48639, "pending": 0, "paidTo": "RYAN", "surgery": "DONE", "partnerShare": 20000, "ryanShare": 28639, "payIn": null, "paidIn": null, "payOut": 20000, "paidOut": 20000, "balance": null, "remarks": null},
  {"row": 28, "name": "ANKUR", "date": "02-11-2026", "phone": "9250000728", "purpose": "CONSULT", "refName": "HARSH", "team": "MEENAKSHI", "location": "DEHRADUN", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 29, "name": "FEROZ KHAN", "date": "02-11-2026", "phone": "9887381868", "purpose": "CONSULT", "refName": "ANJALI GUDIYA", "team": "ASHU", "location": "JAIPUR", "pkg": 60000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 30, "name": "AKHILESH KUMAR", "date": "02-11-2026", "phone": "9142215991", "purpose": "LOAN", "refName": "MEENU", "team": "ASHU", "location": "PATNA", "pkg": 45000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "BAJAJ", "receivable": 40722, "received": 34105, "pending": 6617, "paidTo": "RYAN", "surgery": null, "partnerShare": 20000, "ryanShare": 20722, "payIn": null, "paidIn": null, "payOut": 20000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 31, "name": "UMAR KHAN", "date": "02-11-2026", "phone": "7771845174", "purpose": "CONSULT", "refName": "PRATIKSHA", "team": "MANISHA", "location": "INDORE", "pkg": 45000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 32, "name": "VEDANT PRATAP", "date": "02-11-2026", "phone": "8765284314", "purpose": "CONSULT", "refName": "ABHIJEET", "team": "MANISHA", "location": "LUCKNOW", "pkg": 45000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 33, "name": "ABHISHEK", "date": "02-11-2026", "phone": "9507633190", "purpose": "CONSULT", "refName": "MEENU", "team": "ASHU", "location": "PATNA", "pkg": 0, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 34, "name": "VINAY", "date": "02-11-2026", "phone": "7459960298", "purpose": "CONSULT", "refName": "KHUSHI", "team": "BHARAT SIR", "location": "AHEMDABAD", "pkg": 65000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 35, "name": "NABIYA", "date": "02-11-2026", "phone": "9538890267", "purpose": "COSNULT", "refName": "TANVI", "team": "MEENAKSHI", "location": "BANGALORE", "pkg": 40000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 36, "name": "AVINASH", "date": "03-11-2026", "phone": "8252241447", "purpose": "CONSULT", "refName": "AYUSHI", "team": "BHARAT SIR", "location": "PATNA", "pkg": 40000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "BAJAJ", "receivable": 32615, "received": 32615, "pending": 0, "paidTo": "RYAN", "surgery": "DONE", "partnerShare": 20000, "ryanShare": 12615, "payIn": 1200, "paidIn": 1200, "payOut": 20000, "paidOut": 20000, "balance": null, "remarks": null},
  {"row": 37, "name": "ANKUSH", "date": "03-11-2026", "phone": "9796086786", "purpose": "CONSULT", "refName": "VINEET", "team": "MANISHA", "location": "JAMMU", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 38, "name": "MANOJ VISHWAKARMA", "date": "03-11-2026", "phone": "7610474747", "purpose": "CONSULT+LOAN", "refName": "ANU", "team": "MANISHA", "location": "INDORE", "pkg": 65000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "BAJAJ", "receivable": 55526, "received": 55526, "pending": 0, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": 25000, "ryanShare": 30526, "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 39, "name": "TARUN", "date": "03-11-2026", "phone": "9669007605", "purpose": "CONSULT+LOAN", "refName": "HARSHITA RAI", "team": "BHARAT SIR", "location": "INDORE", "pkg": 50000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "FIBE", "receivable": 46401, "received": 46401, "pending": 0, "paidTo": "RYAN", "surgery": "DONE", "partnerShare": 25000, "ryanShare": 21401, "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": 25000, "balance": null, "remarks": "Planned for 25 Jannuary"},
  {"row": 40, "name": "ANKIT", "date": "04-11-2026", "phone": "6263186924", "purpose": "CONSULT", "refName": "VANSHIKA", "team": "MUSKAN", "location": "INDORE", "pkg": 65000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 41, "name": "MD BADIUZAMA", "date": "04-11-2026", "phone": "9836852079", "purpose": "CONSULT", "refName": "VINEET", "team": "MANISHA", "location": "KOLKATA", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 42, "name": "PAWAN WASKALE", "date": "04-11-2026", "phone": "9424370908", "purpose": "CONSULT", "refName": "ABHIJEET", "team": "MANISHA", "location": "INDORE", "pkg": 45000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 43, "name": "PRADHAN BARDE", "date": "04-11-2026", "phone": "9301614648", "purpose": "CONSULT", "refName": "ABHIJEET", "team": "MANISHA", "location": "INDORE", "pkg": 0, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 44, "name": "ZUNAID", "date": "04-11-2026", "phone": "8282899785", "purpose": "CONSULT", "refName": "SUDHA SHARMA", "team": "MEENAKSHI", "location": "KOLKATA", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Plan in Jannuary"},
  {"row": 45, "name": "RR SHARMA", "date": "04-11-2026", "phone": "7439786334", "purpose": "CONSULT", "refName": "NANCY", "team": "BHARAT SIR", "location": "KOLKATA", "pkg": 65000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 46, "name": "ABHISHEK", "date": "04-11-2026", "phone": "7017367940", "purpose": "CONSULT", "refName": "RAKHI", "team": "MEENAKSHI", "location": "DEHRADUN", "pkg": null, "converted": null, "paymentMode": null, "loanBy": null, "receivable": null, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 47, "name": "ARSHAD", "date": "04-11-2026", "phone": "9929185952", "purpose": "CONSULT", "refName": "SHIVAM", "team": "MANISHA", "location": "AHEMDABAD", "pkg": 65000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "FIBE", "receivable": 57483, "received": 57483, "pending": 0, "paidTo": "RYAN", "surgery": "DONE", "partnerShare": 26800, "ryanShare": 30683, "payIn": null, "paidIn": null, "payOut": 26800, "paidOut": 26800, "balance": null, "remarks": null},
  {"row": 48, "name": "ANUJ", "date": "04-11-2026", "phone": "8269909060", "purpose": "CONSULT", "refName": "BHUMIKA YADAV", "team": "MEENAKSHI", "location": "AHEMDABAD", "pkg": 50000, "converted": "YES", "paymentMode": "CASH", "loanBy": null, "receivable": 50000, "received": 10000, "pending": 40000, "paidTo": "PARTNER", "surgery": null, "partnerShare": null, "ryanShare": null, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 49, "name": "SACHIN", "date": "04-11-2026", "phone": "7665955629", "purpose": "CONSULT", "refName": "NIKKI KUMARI", "team": "MANISHA", "location": "INDORE", "pkg": 40000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "FIBE", "receivable": 38017, "received": 38017, "pending": 0, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": 25000, "ryanShare": 13017, "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": 25000, "balance": null, "remarks": null},
  {"row": 50, "name": "LAKSHMIKANT", "date": "04-11-2026", "phone": "8978573294", "purpose": "CONSULT+LOAN", "refName": "SHAHEEN", "team": "BHARAT SIR", "location": "AHEMDABAD", "pkg": 65000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "FIBE", "receivable": 57483, "received": 57483, "pending": 0, "paidTo": "RYAN", "surgery": "DONE", "partnerShare": 26800, "ryanShare": 30683, "payIn": null, "paidIn": null, "payOut": 26800, "paidOut": 23200, "balance": null, "remarks": null},
  {"row": 51, "name": "ABHIJEET", "date": "04-11-2026", "phone": "7903882667", "purpose": "CONSULT", "refName": "DISHA", "team": "MEENAKSHI", "location": "JAMSHEDPUR", "pkg": 65000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 52, "name": "RITESH", "date": "05-11-2026", "phone": "6239991928", "purpose": "CONSULT", "refName": "BEAUTY", "team": "ASHU", "location": "PATNA", "pkg": 80000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 53, "name": "SUMANT", "date": "05-11-2026", "phone": "7899038896", "purpose": "CONSULT", "refName": "NIKKI KUMARI", "team": "MANISHA", "location": "BANGALORE", "pkg": 0, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 54, "name": "SHUBHAM", "date": "05-11-2026", "phone": "8603982563", "purpose": "CONSULT", "refName": "JYOTI YADAV", "team": "RAHUL", "location": "PATNA", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 55, "name": "CHANDRA BHUSHAN", "date": "05-11-2026", "phone": "9631728188", "purpose": "CONSULT", "refName": "SUDHA SHARMA", "team": "MEENAKSHI", "location": "PATNA", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 56, "name": "SANJAY", "date": "05-11-2026", "phone": "969152185", "purpose": "CONSULT", "refName": "RAKHI", "team": "MEENAKSHI", "location": "INDORE", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 57, "name": "JOYDEEP", "date": "05-11-2026", "phone": "9832113966", "purpose": "CONSULT", "refName": "ANAMIKA KUMARI", "team": "MEENAKSHI", "location": "PATNA", "pkg": null, "converted": null, "paymentMode": null, "loanBy": null, "receivable": null, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 58, "name": "MANOJ", "date": "06-11-2026", "phone": "9412439587", "purpose": "CONSULT", "refName": "NIKKI KUMARI", "team": "MANISHA", "location": "DEHRADUN", "pkg": null, "converted": null, "paymentMode": null, "loanBy": null, "receivable": null, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 59, "name": "MOHIT", "date": "06-11-2026", "phone": "9525906281", "purpose": "CONSULT", "refName": "KRISHNA", "team": "BHARAT SIR", "location": "AHEMDABAD", "pkg": 65000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "BAJAJ", "receivable": 56933, "received": 56933, "pending": 0, "paidTo": "PARTNER", "surgery": "PENDING", "partnerShare": 26800, "ryanShare": 30133, "payIn": 30133, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Surgery booked for 23-November"},
  {"row": 60, "name": "AMAN", "date": "06-11-2026", "phone": "8810568857", "purpose": "CONSULT+LOAN", "refName": "RAKHI", "team": "MEENAKSHI", "location": "BANGALORE", "pkg": 45000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "FIBE", "receivable": 41760, "received": 41760, "pending": 0, "paidTo": "RYAN", "surgery": "DONE", "partnerShare": 25000, "ryanShare": 16760, "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": 25000, "balance": null, "remarks": null},
  {"row": 61, "name": "VINOD KUMAR", "date": "06-11-2026", "phone": "9509787650", "purpose": "CONSULT", "refName": "AJAY", "team": "MANISHA", "location": "JAIPUR", "pkg": null, "converted": null, "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 62, "name": "AMIR ANSARI KHAN", "date": "06-11-2026", "phone": "9557466846", "purpose": "CONSULT", "refName": "PREETI SINGH", "team": "MANISHA", "location": "DEHRADUN", "pkg": 50000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "FIBE", "receivable": 44218, "received": 44218, "pending": 0, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": 25000, "ryanShare": 19218, "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 63, "name": "VIVEK", "date": "06-11-2026", "phone": "7019124037", "purpose": "CONSULT", "refName": "ANMOL", "team": "MEENAKSHI", "location": "BANGALORE", "pkg": 30000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 64, "name": "CHANDAN", "date": "07-11-2026", "phone": "6207918534", "purpose": "CONSULT", "refName": "HARSH", "team": "MEENAKSHI", "location": "RANCHI", "pkg": null, "converted": null, "paymentMode": null, "loanBy": null, "receivable": null, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 65, "name": "SURESH PATEL", "date": "07-11-2026", "phone": "8329066703", "purpose": "CONSULT", "refName": "ANMOL", "team": "MEENAKSHI", "location": "INDORE", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 66, "name": "DHARMENDRA", "date": "07-11-2026", "phone": "9988396595", "purpose": "COSNULT", "refName": "AMAAN", "team": "BHARAT SIR", "location": "AHEMDABAD", "pkg": 65000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 67, "name": "VISHAL", "date": "07-11-2026", "phone": "9099780333", "purpose": "CONSULT", "refName": "NISHA RAJPUT", "team": "BHARAT SIR", "location": "AHEMDABAD", "pkg": 51000, "converted": "YES", "paymentMode": "CASH", "loanBy": null, "receivable": 51000, "received": 5000, "pending": 46000, "paidTo": "PARTNER", "surgery": null, "partnerShare": null, "ryanShare": null, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 68, "name": "NEELAM", "date": "07-11-2026", "phone": "8582989527", "purpose": "CONSULT", "refName": "ABHIJEET", "team": "MANISHA", "location": "KOLKATA", "pkg": null, "converted": null, "paymentMode": null, "loanBy": null, "receivable": null, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 69, "name": "SONU KUMAR", "date": "07-11-2026", "phone": "9905388078", "purpose": "CONSULT", "refName": "HARSH", "team": "MEENAKSHI", "location": "PATNA", "pkg": null, "converted": null, "paymentMode": null, "loanBy": null, "receivable": null, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 70, "name": "SHUBHAM PAL", "date": "07-11-2026", "phone": "7467090306", "purpose": "CONSULT", "refName": "SHIVAM", "team": "MANISHA", "location": "DEHRADUN", "pkg": null, "converted": null, "paymentMode": null, "loanBy": null, "receivable": null, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 71, "name": "SANJIT", "date": "07-11-2026", "phone": "9317710564", "purpose": "CONSULT", "refName": "RAKHI", "team": "MEENAKSHI", "location": "KOLKATA", "pkg": 45000, "converted": "YES", "paymentMode": "UPI", "loanBy": null, "receivable": 45000, "received": 20000, "pending": 25000, "paidTo": "PARTNER", "surgery": null, "partnerShare": 20000, "ryanShare": 25000, "payIn": 20000, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 72, "name": "RAJU", "date": "07-11-2026", "phone": "9695432729", "purpose": "CONSULT", "refName": "MAMTA", "team": "MANISHA", "location": "PATNA", "pkg": 60000, "converted": "YES", "paymentMode": "LOAN+UPI", "loanBy": "BAJAJ", "receivable": 56346, "received": 29346, "pending": 27000, "paidTo": "RYAN", "surgery": null, "partnerShare": null, "ryanShare": null, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 73, "name": "M RAJA", "date": "07-11-2026", "phone": "8871801002", "purpose": "CONSULT", "refName": "TANNU NIRWAN", "team": "BHARAT SIR", "location": "BHOPAL", "pkg": null, "converted": null, "paymentMode": null, "loanBy": null, "receivable": null, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 74, "name": "PRADEEP", "date": "07-11-2026", "phone": "7631167768", "purpose": "CONSULT", "refName": "DISHA", "team": "MEENAKSHI", "location": "RANCHI", "pkg": 74000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 75, "name": "DEEPVIJAY", "date": "07-11-2026", "phone": "8120767585", "purpose": "CONSULT", "refName": "DISHA", "team": "MEENAKSHI", "location": "INDORE", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 76, "name": "ARUNAGSHU SAHA", "date": "07-11-2026", "phone": "8981222948", "purpose": "CONSULT", "refName": "AJAY", "team": "MANISHA", "location": "KOLKATA", "pkg": 55000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 77, "name": "MASOOD BATT", "date": "07-11-2026", "phone": "9622387133", "purpose": "CONSULT", "refName": "PARUL", "team": "ROHIT", "location": "JAMMU", "pkg": 40000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 78, "name": "SOURABH CHAURASIYA", "date": "07-11-2026", "phone": "8349372555", "purpose": "CONSULT", "refName": "TANU THAKUR", "team": "BHARAT SIR", "location": "INDORE", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 79, "name": "ABHAY", "date": "07-11-2026", "phone": "8737801229", "purpose": "COSNULT", "refName": "KAJAL", "team": "ASHU", "location": "BANGALORE", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 80, "name": "KRIPAL SINGH", "date": "07-11-2026", "phone": "8511233535", "purpose": "CONSULT+LOAN", "refName": "TANNU NIRWAN", "team": "BHARAT SIR", "location": "AHEMDABAD", "pkg": 70000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "FIBE", "receivable": 61905, "received": 61905, "pending": 0, "paidTo": "RYAN", "surgery": "DONE", "partnerShare": 26800, "ryanShare": 35105, "payIn": null, "paidIn": null, "payOut": 26800, "paidOut": null, "balance": null, "remarks": "Surgery booked for 17-November"},
  {"row": 81, "name": "Jagarnath", "date": "07-11-2026", "phone": "7061911098", "purpose": "CONSULT", "refName": "VANSHIKA", "team": "MUSKAN", "location": "BANGALORE", "pkg": 70000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "BAJAJ", "receivable": 59630, "received": 58013, "pending": 1617, "paidTo": "RYAN", "surgery": "DONE", "partnerShare": 30000, "ryanShare": 29630, "payIn": 0, "paidIn": null, "payOut": 30000, "paidOut": 30000, "balance": null, "remarks": null},
  {"row": 82, "name": "ANEES", "date": "09-11-2026", "phone": "9945366602", "purpose": "CONSULT", "refName": "ANAMIKA KUMARI", "team": "MEENAKSHI", "location": "BANGALORE", "pkg": 75000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "FIBE", "receivable": 66327, "received": 66327, "pending": 0, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": 37000, "ryanShare": 29327, "payIn": null, "paidIn": null, "payOut": 37000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 83, "name": "AMAN KUMAR", "date": "09-11-2026", "phone": "6202367274", "purpose": "LOAN", "refName": "ANU", "team": "MANISHA", "location": "JAMSHEDPUR", "pkg": 60000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "FIBE", "receivable": 53061, "received": 53061, "pending": 0, "paidTo": "RYAN", "surgery": "DONE", "partnerShare": 25000, "ryanShare": 28061, "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": 25000, "balance": null, "remarks": null},
  {"row": 84, "name": "ANKIT", "date": "10-11-2026", "phone": "9340999707", "purpose": "CONSULT", "refName": "MUSKAN SAHU", "team": "ROHIT", "location": "BHOPAL", "pkg": 60000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Plan in Jannuary 1st week"},
  {"row": 85, "name": "RISHIKESH OSWAL", "date": "10-11-2026", "phone": "8305077407", "purpose": "LOAN", "refName": "HEMANT", "team": "BHARAT SIR", "location": "INDORE", "pkg": 50000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "FIBE", "receivable": 44218, "received": 44218, "pending": 0, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": 25000, "ryanShare": 19218, "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 86, "name": "GANESH", "date": "10-11-2026", "phone": "9179910700", "purpose": "CONSULT", "refName": "SUDHA SHARMA", "team": "MEENAKSHI", "location": "INDORE", "pkg": 45000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 87, "name": "DEV KISHAN JOSHI", "date": "10-11-2026", "phone": "6378681611", "purpose": "LOAN", "refName": "ANIKET SAKET", "team": "MEENAKSHI", "location": "JAIPUR", "pkg": 55000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "FIBE", "receivable": 48639, "received": 48639, "pending": 0, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": 20000, "ryanShare": 28639, "payIn": null, "paidIn": null, "payOut": 20000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 88, "name": "ANKIT CHOUDHARY", "date": "10-11-2026", "phone": "9754259306", "purpose": "CONSULT", "refName": "SUDHA SHARMA", "team": "MEENAKSHI", "location": "INDORE", "pkg": 45000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 89, "name": "VARUN", "date": "11-11-2026", "phone": "9964787781", "purpose": "LOAN", "refName": "ANIKET SAKET", "team": "MEENAKSHI", "location": "BANGALORE", "pkg": 45000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "BAJAJ", "receivable": 37378, "received": 37378, "pending": 0, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": 25000, "ryanShare": 12378, "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 90, "name": "SOHEIL", "date": "11-11-2026", "phone": "7869679656", "purpose": "CONSULT+LOAN", "refName": "ANIKET SAKET", "team": "MEENAKSHI", "location": "INDORE", "pkg": 45000, "converted": "YES", "paymentMode": "UPI", "loanBy": null, "receivable": 45000, "received": 2000, "pending": 43000, "paidTo": "PARTNER", "surgery": null, "partnerShare": null, "ryanShare": null, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 91, "name": "RIYAZ", "date": "11-11-2026", "phone": "8447250998", "purpose": "CONSULT", "refName": "SAKSHI KUMARI", "team": "RAHUL", "location": "BANGALORE", "pkg": 50000, "converted": "YES", "paymentMode": "UPI", "loanBy": null, "receivable": 50000, "received": 5000, "pending": 45000, "paidTo": "PARTNER", "surgery": null, "partnerShare": null, "ryanShare": null, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 92, "name": "TANVIR", "date": "11-11-2026", "phone": "7050982389", "purpose": "CONSULT", "refName": "ABHIJEET", "team": "MANISHA", "location": "RANCHI", "pkg": null, "converted": null, "paymentMode": null, "loanBy": null, "receivable": null, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 93, "name": "SHOAIB", "date": "11-11-2026", "phone": "7050982389", "purpose": "CONSULT", "refName": "ABHIJEET", "team": "MANISHA", "location": "RANCHI", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": null, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 94, "name": "YOGESH", "date": "11-11-2026", "phone": "7737385960", "purpose": "CONSULT", "refName": "PRACHI", "team": "ASHU", "location": "JAIPUR", "pkg": 45000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 95, "name": "SIBANANDA SETHY", "date": "11-11-2026", "phone": "8144352070", "purpose": "CONSULT+LOAN", "refName": "PRATIKSHA", "team": "MANISHA", "location": "RANCHI", "pkg": 65000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "FIBE", "receivable": 57483, "received": 57483, "pending": 0, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": 25000, "ryanShare": 32483, "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 96, "name": "SHREEVINAS NAIDU", "date": "12-11-2026", "phone": "8867222632", "purpose": "CONSULT", "refName": "NIKITA YADAV", "team": "CORE TEAM", "location": "BANGALORE", "pkg": 50000, "converted": "YES", "paymentMode": "UPI", "loanBy": null, "receivable": 50000, "received": 5000, "pending": 45000, "paidTo": "PARTNER", "surgery": null, "partnerShare": null, "ryanShare": null, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 97, "name": "ASHWIN MUDE", "date": "12-11-2026", "phone": "8468990526", "purpose": "PENDING CLEAR", "refName": "BHUMIKA YADAV", "team": "MEENAKSHI", "location": "NAGPUR", "pkg": 4000, "converted": "YES", "paymentMode": "UPI", "loanBy": null, "receivable": 4000, "received": 4000, "pending": 0, "paidTo": "PARTNER", "surgery": "DONE", "partnerShare": null, "ryanShare": null, "payIn": 4000, "paidIn": 4000, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 98, "name": "PRITESH RATHORE", "date": "12-11-2026", "phone": "8929044752", "purpose": "CONSULT", "refName": "KRISHNA", "team": "BHARAT SIR", "location": "PUNE", "pkg": 25000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 99, "name": "DAMODHAR BANDHRAM", "date": "12-11-2026", "phone": "9989686318", "purpose": "CONSULT", "refName": "HARSH", "team": "ASHU", "location": "INDORE", "pkg": 45000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 100, "name": "RAKESH", "date": "12-11-2026", "phone": "9827267741", "purpose": "CONSULT", "refName": "VINEET", "team": "MANISHA", "location": "BHOPAL", "pkg": 70000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 101, "name": "MRITYUNAJAY", "date": "12-11-2026", "phone": "70740 62994", "purpose": "CONSULT", "refName": "TANU THAKUR", "team": "BHARAT SIR", "location": "KOLKATA", "pkg": 65000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 102, "name": "VINOD", "date": "12-11-2026", "phone": "6360582167", "purpose": "CONSULT", "refName": "HARSH", "team": "MEENAKSHI", "location": "BANGALORE", "pkg": 40000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 103, "name": "SOHEIL", "date": "12-11-2026", "phone": "78696 79656", "purpose": "PENDING CLEAR", "refName": "ANIKET SAKET", "team": "MEENAKSHI", "location": "INDORE", "pkg": 45000, "converted": "YES", "paymentMode": "CASH", "loanBy": null, "receivable": 43000, "received": 43000, "pending": 0, "paidTo": "PARTNER", "surgery": "DONE", "partnerShare": 25000, "ryanShare": 20000, "payIn": 20000, "paidIn": 11000, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 104, "name": "SOURAB", "date": "12-11-2026", "phone": "90799 33499", "purpose": "CONSULT", "refName": "TANU THAKUR", "team": "BHARAT SIR", "location": "JAIPUR", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 105, "name": "AMIT", "date": "13-11-2026", "phone": "9086165400", "purpose": "CONSULT", "refName": "VINEET", "team": "MANISHA", "location": "JAMMU", "pkg": 40000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 106, "name": "KADIR SHAHID", "date": "13-11-2026", "phone": "9767674535", "purpose": "PENDING CLEAR", "refName": "AHAY DAHIYA", "team": "MUSKAN", "location": "NAGPUR", "pkg": 45000, "converted": "YES", "paymentMode": "CASH", "loanBy": null, "receivable": 21617, "received": 21617, "pending": 0, "paidTo": "PARTNER", "surgery": "DONE", "partnerShare": 25000, "ryanShare": 20000, "payIn": 20000, "paidIn": 20000, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 107, "name": "SANOJ", "date": "13-11-2026", "phone": "9525975535", "purpose": "ONLINE CONSULT", "refName": "RAKHI", "team": "MEENAKSHI", "location": "RANCHI", "pkg": 60000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 108, "name": "SHIVAM SINGH", "date": "13-11-2026", "phone": "6352640927", "purpose": "CONSULT", "refName": "NISHA RAJPUT", "team": "BHARAT SIR", "location": "AHEMDABAD", "pkg": 50000, "converted": "YES", "paymentMode": "UPI", "loanBy": null, "receivable": 50000, "received": 1800, "pending": 48200, "paidTo": "PARTNER", "surgery": null, "partnerShare": null, "ryanShare": null, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 109, "name": "RASHID AHMED", "date": "13-11-2026", "phone": "9131969634", "purpose": "CONSULT", "refName": "AJAY", "team": "MANISHA", "location": "INDORE", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 110, "name": "MD HABIBUR RAHAMAN", "date": "13-11-2026", "phone": "89428 86932", "purpose": "CONSULT", "refName": "ANJALI MATHUR", "team": "BHARAT SIR", "location": "KOLKATA", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 111, "name": "SHEIKHAR SHAON", "date": "13-11-2026", "phone": "8372041395", "purpose": "CONSULT", "refName": "VINEET", "team": "MANISHA", "location": "KOLKATA", "pkg": 45000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "BAJAJ", "receivable": 38072, "received": 38072, "pending": 0, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": 20000, "ryanShare": 18072, "payIn": null, "paidIn": null, "payOut": 20000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 112, "name": "MR. VAHID", "date": "13-11-2026", "phone": "9693065235", "purpose": "ONLINE CONSULT", "refName": "HARSH", "team": "MEENAKSHI", "location": "RANCHI", "pkg": 60000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Surgery booked for 17-November"},
  {"row": 113, "name": "YASH", "date": "13-11-2026", "phone": "9106381885", "purpose": "CONSULT+LOAN", "refName": "LOVELY", "team": "BHARAT SIR", "location": "AHEMDABAD", "pkg": 50000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "BAJAJ", "receivable": 48007, "received": 48007, "pending": 0, "paidTo": "RYAN", "surgery": "DONE", "partnerShare": 26800, "ryanShare": 21207, "payIn": null, "paidIn": null, "payOut": 26800, "paidOut": null, "balance": 26800, "remarks": "Loan done pt. Visited on 15 November for Blood test."},
  {"row": 114, "name": "ANUJ", "date": "14-11-2026", "phone": "8269909060", "purpose": "CONSULT", "refName": "BHUMIKA YADAV", "team": "MEENAKSHI", "location": "AHEMDABAD", "pkg": 50000, "converted": "YES", "paymentMode": "CASH", "loanBy": null, "receivable": 50000, "received": 40000, "pending": 0, "paidTo": "PARTNER", "surgery": "DONE", "partnerShare": 26800, "ryanShare": 23200, "payIn": 23200, "paidIn": null, "payOut": 0, "paidOut": null, "balance": 23200, "remarks": "Full payment done."},
  {"row": 115, "name": "Harshit", "date": "14-11-2026", "phone": "9004952702", "purpose": "CONSULT", "refName": "ROUNAK", "team": "MEENAKSHI", "location": "JAIPUR", "pkg": 55000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": 0, "ryanShare": 0, "payIn": 0, "paidIn": null, "payOut": 0, "paidOut": null, "balance": null, "remarks": "Surgery plan by December end"},
  {"row": 116, "name": "Biplab", "date": "14-11-2026", "phone": "9679213315", "purpose": "CONSULT", "refName": "PREETI SINGH", "team": "MANISHA", "location": "BANGALORE", "pkg": 60000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": 0, "ryanShare": 0, "payIn": 0, "paidIn": null, "payOut": 0, "paidOut": null, "balance": null, "remarks": "Needs time till 16 dec for confirming"},
  {"row": 117, "name": "Rahul chavda", "date": "14-11-2026", "phone": "6352035354", "purpose": "CONSULT", "refName": "PRATIKSHA", "team": "MANISHA", "location": "AHEMDABAD", "pkg": 70000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": 0, "ryanShare": 0, "payIn": 0, "paidIn": null, "payOut": 0, "paidOut": null, "balance": null, "remarks": "Plan by 2nd week of December"},
  {"row": 118, "name": "Animesh Mistri", "date": "14-11-2026", "phone": "8597469451", "purpose": "CONSULT", "refName": "BHOOMI", "team": "ROHIT", "location": "KOLKATA", "pkg": 50000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "BAJAJ", "receivable": 42698, "received": 42698, "pending": 0, "paidTo": "RYAN", "surgery": "DONE", "partnerShare": 20000, "ryanShare": 22698, "payIn": 0, "paidIn": null, "payOut": 20000, "paidOut": 20000, "balance": 20000, "remarks": "Loan Done"},
  {"row": 119, "name": "Laltu mahato", "date": "14-11-2026", "phone": "9635366251", "purpose": "CONSULT", "refName": "SHAHEEN", "team": "BHARAT SIR", "location": "KOLKATA", "pkg": 70000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": 0, "ryanShare": 0, "payIn": 0, "paidIn": null, "payOut": 0, "paidOut": null, "balance": null, "remarks": "Needs some time to think."},
  {"row": 120, "name": "Arshad khan", "date": "14-11-2026", "phone": "7879331348", "purpose": "CONSULT", "refName": "SHAHEEN", "team": "BHARAT SIR", "location": "INDORE", "pkg": 45000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": 0, "ryanShare": 0, "payIn": 0, "paidIn": null, "payOut": 0, "paidOut": null, "balance": null, "remarks": "Plan in few days"},
  {"row": 121, "name": "Bhola", "date": "15-11-2026", "phone": "8755184943", "purpose": "CONSULT", "refName": "MEENU", "team": "ASHU", "location": "DEHRADUN", "pkg": 45000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": 0, "ryanShare": 0, "payIn": 0, "paidIn": null, "payOut": 0, "paidOut": null, "balance": null, "remarks": "PKG provided 45k. pt ka abhi budget nahi hai HT ka"},
  {"row": 122, "name": "Akshay sharma", "date": "15-11-2026", "phone": "7023454856", "purpose": "LOAN", "refName": "ABHIJEET", "team": "MANISHA", "location": "JAIPUR", "pkg": 70000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "FIBE", "receivable": 68215, "received": 68215, "pending": 0, "paidTo": "RYAN", "surgery": "DONE", "partnerShare": 20000, "ryanShare": 48215, "payIn": 0, "paidIn": null, "payOut": 20000, "paidOut": 20000, "balance": 20000, "remarks": "Loan done pt."},
  {"row": 123, "name": "Lucky", "date": "15-11-2026", "phone": "6267933188", "purpose": "CONSULT", "refName": "SHIVAM", "team": "MANISHA", "location": "INDORE", "pkg": 55000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Surgery plan after 2month"},
  {"row": 124, "name": "Praduman", "date": "15-11-2026", "phone": "9824756194", "purpose": "CONSULT", "refName": "ANAMIKA KUMARI", "team": "MEENAKSHI", "location": "AHEMDABAD", "pkg": 65000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Will discuss at home and tell by tomorrow"},
  {"row": 125, "name": "Rajkumar", "date": "15-11-2026", "phone": "9829016100", "purpose": "CONSULT", "refName": "MAMTA", "team": "MANISHA", "location": "JAIPUR", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Will visit on Tuesday with wife for booking."},
  {"row": 126, "name": "Swapan", "date": "15-11-2026", "phone": "8697990104", "purpose": "CONSULT", "refName": "JYOTI YADAV", "team": "RAHUL", "location": "KOLKATA", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Sir pt interested h but Abhi nhi karana h inhe Dec ke last mai karana h aur PKG ko leke bhi discount ke liye bol rahe the maine pucha ki apko Ryan se kitna bola h tho bol rahe h 35k mai boli agr ap abhi Booking karenge tho 50k main kmm krwa skti hun tho bole ghr jaake baat karenge uske bd bata denge."},
  {"row": 127, "name": "Roman shaikh", "date": "15-11-2026", "phone": "8200362560", "purpose": "CONSULT", "refName": "ABHIJEET", "team": "MANISHA", "location": "AHEMDABAD", "pkg": null, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "he has already undergone hair transplant at Vama clinic"},
  {"row": 128, "name": "Kasim shaikh", "date": "15-11-2026", "phone": "7041107455", "purpose": "CONSULT", "refName": "ABHIJEET", "team": "MANISHA", "location": "AHEMDABAD", "pkg": 60000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Kasim needs ht given him 60k rate wants to get it done in Jan27 will still discuss with family and get back, will mostly get it done in emi and will come for blood test once his family confirms"},
  {"row": 129, "name": "Rizwan khan", "date": "15-11-2026", "phone": "7771800900", "purpose": "CONSULT", "refName": "TANVI", "team": "MEENAKSHI", "location": "INDORE", "pkg": 55000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Surger plan in December"},
  {"row": 130, "name": "Aman Bamniya", "date": "15-11-2026", "phone": "9111910906", "purpose": "CONSULT", "refName": "ANJALI GUDIYA", "team": "BHARAT SIR", "location": "INDORE", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Surgery plan after December"},
  {"row": 131, "name": "Amaan", "date": "15-11-2026", "phone": "9929855285", "purpose": "CONSULT", "refName": "MEENU", "team": "ASHU", "location": "JAIPUR", "pkg": 45000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "45K PKG bhi zada laga. will think about it."},
  {"row": 132, "name": "Devi Prasad verma", "date": "15-11-2026", "phone": "8120767585", "purpose": "LOAN", "refName": "DISHA", "team": "MEENAKSHI", "location": "INDORE", "pkg": 45000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "FIBE", "receivable": 39796, "received": 39796, "pending": 0, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": 25000, "ryanShare": 14796, "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": null, "balance": null, "remarks": "Loan Done"},
  {"row": 133, "name": "Faizan", "date": "16-11-2026", "phone": "8839811620", "purpose": "CONSULT", "refName": "AREEB", "team": "ROHIT", "location": "BHOPAL", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "2 3 din me btayege ghar pr baat krke"},
  {"row": 134, "name": "Ibrahim", "date": "16-11-2026", "phone": "9303656699", "purpose": "CONSULT", "refName": "LOVELY", "team": "BHARAT SIR", "location": "BHOPAL", "pkg": 45000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Nov 25 tk btayege"},
  {"row": 135, "name": "Pawan", "date": "16-11-2026", "phone": "99269 28180", "purpose": "CONSULT", "refName": "MANISHA", "team": "MEENAKSHI", "location": "INDORE", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Surgery plan December month"},
  {"row": 136, "name": "Ramesh", "date": "16-11-2026", "phone": "98292 37541", "purpose": "CONSULT", "refName": "VINEET", "team": "MANISHA", "location": "JAIPUR", "pkg": 60000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "1-2 din m aayenge or btayenge"},
  {"row": 137, "name": "Viraj Chavda", "date": "16-11-2026", "phone": "7021731018", "purpose": "CONSULT", "refName": "NIKITA YADAV", "team": "CORE TEAM", "location": "AHEMDABAD", "pkg": 65000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Consultation done given him 65k rate will be getting his transplant done this month after discussing with family today , will pay by cash or upi doesn’t want emi no blood reports done"},
  {"row": 138, "name": "Gopal", "date": "16-11-2026", "phone": "9825847868", "purpose": "CONSULT", "refName": "TANU THAKUR", "team": "CORE TEAM", "location": "AHEMDABAD", "pkg": 55000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Consultation done for Mr Gopal Patel given him 55k after discount as he saw the add of 39999 unlimited graphs, will confirm in 2-3 days time and will get it done on emi as he wants to get his transplant done next week probably, kindly coordinate with the patient accordingly"},
  {"row": 139, "name": "Jabir khan", "date": "16-11-2026", "phone": "80734 27490", "purpose": "CONSULT", "refName": "MAMTA", "team": "MANISHA", "location": "BANGALORE", "pkg": 55000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 140, "name": "Prashant", "date": "16-11-2026", "phone": "9826911020", "purpose": "BOOKING", "refName": "DISHA", "team": "MEENAKSHI", "location": "INDORE", "pkg": 50000, "converted": "YES", "paymentMode": "UPI", "loanBy": null, "receivable": 50000, "received": 1000, "pending": 49000, "paidTo": "RYAN", "surgery": null, "partnerShare": null, "ryanShare": null, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 141, "name": "Thomas", "date": "17-11-2026", "phone": "8000722999", "purpose": "CONSULT", "refName": "ABHISHEK", "team": "BHARAT SIR", "location": "AHEMDABAD", "pkg": 55000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Consultation done given him 55k rate as ex army officer he said will discuss with wife and then take a decision he is convinced however his wife is disagreeing will do it on emi no deposit given nor blood reports done"},
  {"row": 142, "name": "Nitish", "date": "17-11-2026", "phone": "72609 25713", "purpose": "CONSULT", "refName": "VINEET", "team": "MANISHA", "location": "PATNA", "pkg": null, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 143, "name": "Prashant", "date": "17-11-2026", "phone": "6263262695", "purpose": "CONSULT", "refName": "SHIVAM", "team": "MANISHA", "location": "BHOPAL", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "50k explain patient ghar pr baat krke btayege50k explain patient ghar pr baat krke btayege"},
  {"row": 144, "name": "Manoj", "date": "17-11-2026", "phone": "8780794570", "purpose": "CONSULT", "refName": "SUDHA SHARMA", "team": "MEENAKSHI", "location": "AHEMDABAD", "pkg": 65000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Manoj said he will discuss with family and get back as he wants to get it done in December mostly given him 65k rate , wants to get it done on emi mostly no deposit given"},
  {"row": 145, "name": "Satish Bhai", "date": "17-11-2026", "phone": "6353794890", "purpose": "LOAN", "refName": "MAMTA", "team": "MANISHA", "location": "AHEMDABAD", "pkg": 50000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "FIBE", "receivable": 45986, "received": 45986, "pending": 0, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": 26800, "ryanShare": 19186, "payIn": null, "paidIn": null, "payOut": 26800, "paidOut": null, "balance": null, "remarks": "Loan Done"},
  {"row": 146, "name": "Firoz", "date": "17-11-2026", "phone": "8193903406", "purpose": "LOAN", "refName": "NISHA RAJPUT", "team": "BHARAT SIR", "location": "BANGALORE", "pkg": 50000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "BAJAJ", "receivable": 41893, "received": 41893, "pending": 0, "paidTo": "RYAN", "surgery": "DONE", "partnerShare": 25000, "ryanShare": 16893, "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": 25000, "balance": null, "remarks": "Loan Done"},
  {"row": 147, "name": "Rohan", "date": "17-11-2026", "phone": "8240705562", "purpose": "BOOKING", "refName": "ANMOL", "team": "MEENAKSHI", "location": "KOLKATA", "pkg": 50000, "converted": "YES", "paymentMode": "UPI", "loanBy": null, "receivable": 50000, "received": 1000, "pending": 49000, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": null, "ryanShare": 1000, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 148, "name": "Sk Nurislam", "date": "17-11-2026", "phone": "83889 30629", "purpose": "CONSULT", "refName": "PRATIKSHA", "team": "MANISHA", "location": "KOLKATA", "pkg": 55000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "20 NOVEMBER ko aaenge for booking"},
  {"row": 149, "name": "Akhekish Malviya", "date": "17-11-2026", "phone": "70048 46694", "purpose": "CONSULT", "refName": "SUDHA SHARMA", "team": "MEENAKSHI", "location": "PATNA", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Surgery plan in december"},
  {"row": 150, "name": "Uttam", "date": "17-11-2026", "phone": "93311 52661", "purpose": "CONSULT", "refName": "NIKKI KUMARI", "team": "MANISHA", "location": "KOLKATA", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Has done HT once before. will think and tell"},
  {"row": 151, "name": "Sandeep Kumar", "date": "17-11-2026", "phone": "7974616178", "purpose": "CONSULT", "refName": "KASHISH", "team": "MEENAKSHI", "location": "INDORE", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": null, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Plan after 1 month"},
  {"row": 152, "name": "Sammer khan", "date": "17-11-2026", "phone": "70008 00034", "purpose": "CONSULT", "refName": "ANU", "team": "MANISHA", "location": "BHOPAL", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Next month plan"},
  {"row": 153, "name": "Pawan kumar", "date": "17-11-2026", "phone": "70048 46694", "purpose": "CONSULT", "refName": "SUDHA SHARMA", "team": "MEENAKSHI", "location": "PATNA", "pkg": 52000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Loan of 30k rejected in fibe. Not checked in bajaj yet"},
  {"row": 154, "name": "Shubam shukla", "date": "17-11-2026", "phone": "81035 39486", "purpose": "CONSULT", "refName": "MANISHA", "team": "MEENAKSHI", "location": "AHEMDABAD", "pkg": 65000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Will confirm by tomorrow"},
  {"row": 155, "name": "Maheshwar", "date": "18-11-2026", "phone": "87924 62582", "purpose": "CONSULT", "refName": "MAMTA", "team": "MANISHA", "location": "BANGALORE", "pkg": 55000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "FIBE", "receivable": 51041, "received": 51041, "pending": 0, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": 25000, "ryanShare": 26041, "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 156, "name": "Soyab", "date": "18-11-2026", "phone": "93278 27345", "purpose": "CONSULT", "refName": "SUDHA SHARMA", "team": "MEENAKSHI", "location": "AHEMDABAD", "pkg": 60000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "LOAN rejected everywhere."},
  {"row": 157, "name": "Azeem baig", "date": "18-11-2026", "phone": "9721666777", "purpose": "CONSULT", "refName": "NIKITA YADAV", "team": "CORE TEAM", "location": "LUCKNOW", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "HT plan next month"},
  {"row": 158, "name": "Ravi", "date": "18-11-2026", "phone": "9316919532", "purpose": "CONSULT", "refName": "NANCY", "team": "BHARAT SIR", "location": "AHEMDABAD", "pkg": 65000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Loan reject from bajaj and fibe of self and a friend."},
  {"row": 159, "name": "Gourav", "date": "18-11-2026", "phone": "95595 81208", "purpose": "CONSULT", "refName": "RAKHI", "team": "MEENAKSHI", "location": "LUCKNOW", "pkg": 65000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "pt ka ek bar transplant ho chuka h 2nd time krwa re h thoda time chaiye unko sochne k liye. Pkg 65k dhi"},
  {"row": 160, "name": "Asim", "date": "18-11-2026", "phone": "9998352580", "purpose": "CONSULT", "refName": "MANSI", "team": "BHARAT SIR", "location": "AHEMDABAD", "pkg": 65000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": null, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "will be doing by cash/upi no emi nor deposit given, will confirm by tomorrow for Hair transplant if they want to proceed with us or not"},
  {"row": 161, "name": "Nizam", "date": "18-11-2026", "phone": "7575048448", "purpose": "CONSULT", "refName": "MANSI", "team": "BHARAT SIR", "location": "AHEMDABAD", "pkg": 65000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "will be doing by cash/upi no emi nor deposit given, will confirm by tomorrow for Hair transplant if they want to proceed with us or not"},
  {"row": 162, "name": "Faraz", "date": "18-11-2026", "phone": "79877 03840", "purpose": "CONSULT", "refName": "HARSH", "team": "MEENAKSHI", "location": "BHOPAL", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Interested in loan. will tell in a few days."},
  {"row": 163, "name": "Ikram", "date": "18-11-2026", "phone": "93405 97866", "purpose": "CONSULT", "refName": "ANMOL", "team": "MEENAKSHI", "location": "BHOPAL", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Interested in loan. will tell in a few days."},
  {"row": 164, "name": "Shadab", "date": "18-11-2026", "phone": "99177 27624", "purpose": "CONSULT", "refName": "ANMOL", "team": "MEENAKSHI", "location": "DEHRADUN", "pkg": 42000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 165, "name": "Vimal", "date": "18-11-2026", "phone": "85110 84788", "purpose": "CONSULT", "refName": "SUDHANSHU", "team": "BHARAT SIR", "location": "AHEMDABAD", "pkg": 40000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 166, "name": "Samim ansari", "date": "19-11-2026", "phone": "74938 30994", "purpose": "LOAN", "refName": "SUDHANSHU", "team": "BHARAT SIR", "location": "PATNA", "pkg": 55000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "BAJAJ", "receivable": 45314, "received": 45314, "pending": 0, "paidTo": "RYAN", "surgery": "DONE", "partnerShare": 20000, "ryanShare": 25314, "payIn": null, "paidIn": null, "payOut": 20000, "paidOut": 20000, "balance": null, "remarks": null},
  {"row": 167, "name": "Chirag", "date": "19-11-2026", "phone": "9054244874", "purpose": "CONSULT", "refName": "HARSH", "team": "MEENAKSHI", "location": "AHEMDABAD", "pkg": 65000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Loan rejected from both Bajaj & Fibe"},
  {"row": 168, "name": "Virendra solanki", "date": "19-11-2026", "phone": "9879841986", "purpose": "CONSULT", "refName": "MANISHA", "team": "MEENAKSHI", "location": "AHEMDABAD", "pkg": 65000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Will tell in 2-3 days."},
  {"row": 169, "name": "Sahil khan", "date": "19-11-2026", "phone": "8619934285", "purpose": "BOOKING", "refName": "ANU", "team": "MANISHA", "location": "JAIPUR", "pkg": 48000, "converted": "YES", "paymentMode": "CASH", "loanBy": null, "receivable": 45044, "received": 500, "pending": 44544, "paidTo": "CLINIC", "surgery": null, "partnerShare": null, "ryanShare": 500, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 170, "name": "Mantu", "date": "19-11-2026", "phone": "96954 69744", "purpose": "LOAN", "refName": "SHAHEEN", "team": "BHARAT SIR", "location": "LUCKNOW", "pkg": 50000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "BAJAJ", "receivable": 41893, "received": 41893, "pending": 0, "paidTo": "RYAN", "surgery": "DONE", "partnerShare": 25000, "ryanShare": 16893, "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": 25000, "balance": null, "remarks": null},
  {"row": 171, "name": "Manaj", "date": "19-11-2026", "phone": "89278 32157", "purpose": "LOAN", "refName": "ANUJ", "team": "RAHUL", "location": "KOLKATA", "pkg": 60000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "BAJAJ", "receivable": 49547, "received": 49547, "pending": 0, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": 20000, "ryanShare": 29547, "payIn": null, "paidIn": null, "payOut": 20000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 172, "name": "Jagarnath", "date": "19-11-2026", "phone": "7061911098", "purpose": "PENDING CLEARED", "refName": "VANSHIKA", "team": "MUSKAN", "location": "BANGALORE", "pkg": 70000, "converted": "YES", "paymentMode": "UPI", "loanBy": null, "receivable": 1617, "received": 1617, "pending": 0, "paidTo": "RYAN", "surgery": "DONE", "partnerShare": null, "ryanShare": null, "payIn": 0, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Loan done pt. Visited on 15 November for Blood test."},
  {"row": 173, "name": "Kishan", "date": "19-11-2026", "phone": "8160787790", "purpose": "CONSULT", "refName": "HARSH", "team": "MEENAKSHI", "location": "JAIPUR", "pkg": 55000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Pkg given 55k dhi. Will visit again in 15-20 days."},
  {"row": 174, "name": "Adil khan", "date": "19-11-2026", "phone": "9504447864", "purpose": "CONSULT", "refName": "SHIVAM", "team": "MANISHA", "location": "PATNA", "pkg": 60000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Dhi pkg 60 .Hairline reconstruction. Will tell in 1- 2 days"},
  {"row": 175, "name": "Chandan", "date": "19-11-2026", "phone": "8957641195", "purpose": "CONSULT", "refName": "SHAHEEN", "team": "BHARAT SIR", "location": "LUCKNOW", "pkg": 45000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Loan rejected from both Bajaj & Fibe"},
  {"row": 176, "name": "prem kumar", "date": "19-11-2026", "phone": "9525382748", "purpose": "CONSULT", "refName": "MAMTA", "team": "MANISHA", "location": "PATNA", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Will discuss with parents and get back in 1 week."},
  {"row": 177, "name": "Anas", "date": "19-11-2026", "phone": "95195 72195", "purpose": "CONSULT", "refName": "SUDHA SHARMA", "team": "MEENAKSHI", "location": "LUCKNOW", "pkg": 55000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Surgery plan next month"},
  {"row": 178, "name": "Jitender patel", "date": "19-11-2026", "phone": "9826515575", "purpose": "CONSULT", "refName": "ANJALI SINGH", "team": "CORE TEAM", "location": "INDORE", "pkg": 55000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Plan in 1 week"},
  {"row": 179, "name": "Jay", "date": "19-11-2026", "phone": "72030 67404", "purpose": "CONSULT", "refName": "RAKHI", "team": "MEENAKSHI", "location": "AHEMDABAD", "pkg": 65000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Loan processing hampered."},
  {"row": 180, "name": "Jay", "date": "20-11-2026", "phone": "7203067404", "purpose": "LOAN", "refName": "HARSH", "team": "MEENAKSHI", "location": "AHEMDABAD", "pkg": 63000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "FIBE", "receivable": 55714, "received": 55714, "pending": 0, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": 26800, "ryanShare": 28914, "payIn": null, "paidIn": null, "payOut": 26800, "paidOut": null, "balance": null, "remarks": "Loan processing hampered."},
  {"row": 181, "name": "Arshad", "date": "20-11-2026", "phone": "6307095329", "purpose": "CONSULT", "refName": "ANAMIKA KUMARI", "team": "MEENAKSHI", "location": "LUCKNOW", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Surgery plan next month (December)"},
  {"row": 182, "name": "Ajay", "date": "20-11-2026", "phone": "9888253320", "purpose": "CONSULT", "refName": "VINEET", "team": "MANISHA", "location": "CHANDIGARH", "pkg": 70000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Discuss karke btayenge . Plan nhi h nah budget h abhi . Pkg - 70k dhi"},
  {"row": 183, "name": "Mohd Aziz", "date": "20-11-2026", "phone": "9636055583", "purpose": "LOAN", "refName": "MUSKAN", "team": "ROHIT", "location": "JAIPUR", "pkg": 50000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "FIBE", "receivable": 44218, "received": 44218, "pending": 0, "paidTo": "RYAN", "surgery": "DONE", "partnerShare": 20000, "ryanShare": 24218, "payIn": null, "paidIn": null, "payOut": 20000, "paidOut": 20000, "balance": null, "remarks": null},
  {"row": 184, "name": "DHANAJAY THAKUR", "date": "20-11-2026", "phone": "90312 15696", "purpose": "CONSULT", "refName": "HIMANSHI", "team": "BHARAT SIR", "location": "PUNE", "pkg": 40000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 185, "name": "RIYAZ", "date": "20-11-2026", "phone": "8447250998", "purpose": "LOAN", "refName": "SAKSHI KUMARI", "team": "RAHUL", "location": "BANGALORE", "pkg": 50000, "converted": "YES", "paymentMode": "UPI", "loanBy": null, "receivable": 40138, "received": 20138, "pending": 20000, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": 25000, "ryanShare": 15138, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 186, "name": "Pallav jain", "date": "20-11-2026", "phone": "8878478256", "purpose": "LOAN", "refName": "TANIYA", "team": "MANISHA", "location": "BHOPAL", "pkg": 55000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "BAJAJ", "receivable": 46244, "received": 46244, "pending": 0, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": 25000, "ryanShare": 21244, "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 187, "name": "Mrityunjoy", "date": "20-11-2026", "phone": "7074062994", "purpose": "LOAN", "refName": "SUDHA SHARMA", "team": "MEENAKSHI", "location": "KOLKATA", "pkg": 50000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "FIBE", "receivable": 44218, "received": 44218, "pending": 0, "paidTo": "RYAN", "surgery": "DONE", "partnerShare": 20000, "ryanShare": 24218, "payIn": null, "paidIn": null, "payOut": 20000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 188, "name": "Mohammed mubeen", "date": "20-11-2026", "phone": "79743 10955", "purpose": "CONSULT", "refName": "AJAY", "team": "MANISHA", "location": "BHOPAL", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "pkg given 50k. Sunday tak final bataenge"},
  {"row": 189, "name": "Danish Akhtar", "date": "20-11-2026", "phone": "9425266469", "purpose": "SURGERY", "refName": "RINKY", "team": "BHARAT SIR", "location": "BANGALORE", "pkg": 60000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "FIBE", "receivable": 52274, "received": 52274, "pending": 0, "paidTo": "RYAN", "surgery": "DONE", "partnerShare": 25000, "ryanShare": 32274, "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": 25000, "balance": null, "remarks": "5K Booking amount paid in October"},
  {"row": 190, "name": "Rajiv Ranjan rai", "date": "21-11-2026", "phone": "7054443680", "purpose": "PENDING CLEAR", "refName": "PARUL", "team": "ROHIT", "location": "LUCKNOW", "pkg": 50000, "converted": "YES", "paymentMode": "UPI", "loanBy": null, "receivable": 1617, "received": 1617, "pending": 0, "paidTo": "RYAN", "surgery": "DONE", "partnerShare": null, "ryanShare": null, "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": 25000, "balance": null, "remarks": null},
  {"row": 191, "name": "Antu Kumar", "date": "21-11-2026", "phone": "7001293972", "purpose": "CASH", "refName": "KRISHNA", "team": "BHARAT SIR", "location": "KOLKATA", "pkg": 55000, "converted": "YES", "paymentMode": "CASH", "loanBy": null, "receivable": 50000, "received": 30000, "pending": 20000, "paidTo": "PARTNER", "surgery": null, "partnerShare": null, "ryanShare": 30000, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 192, "name": "Antu Kumar", "date": "21-11-2026", "phone": "7001293972", "purpose": "UPI", "refName": "KRISHNA", "team": "BHARAT SIR", "location": "KOLKATA", "pkg": 55000, "converted": "YES", "paymentMode": "UPI", "loanBy": null, "receivable": 20000, "received": 20000, "pending": 0, "paidTo": "RYAN", "surgery": "DONE", "partnerShare": 20000, "ryanShare": 35000, "payIn": 35000, "paidIn": 35000, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 193, "name": "BALRAM PATIDAR", "date": "21-11-2026", "phone": "8964818010", "purpose": "LOAN", "refName": "PARUL", "team": "ROHIT", "location": "INDORE", "pkg": 50000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "BAJAJ", "receivable": 41661, "received": 41661, "pending": 0, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": 25000, "ryanShare": 16661, "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 194, "name": "Suhail khan", "date": "21-11-2026", "phone": "9380789003", "purpose": "LOAN", "refName": "ROUNAK", "team": "MEENAKSHI", "location": "BANGALORE", "pkg": 60000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "FIBE", "receivable": 53061, "received": 53061, "pending": 0, "paidTo": "RYAN", "surgery": "DONE", "partnerShare": 30000, "ryanShare": 23061, "payIn": null, "paidIn": null, "payOut": 30000, "paidOut": 30000, "balance": null, "remarks": null},
  {"row": 195, "name": "Nitin", "date": "21-11-2026", "phone": "9374177760", "purpose": "LOAN", "refName": "SHAHEEN", "team": "BHARAT SIR", "location": "AHEMDABAD", "pkg": 70000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "BAJAJ", "receivable": 61446, "received": 61446, "pending": 0, "paidTo": "PARTNER", "surgery": "PENDING", "partnerShare": 26800, "ryanShare": 34646, "payIn": 34646, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Surgery on 5 december"},
  {"row": 196, "name": "Aliya", "date": "21-11-2026", "phone": "9045240210", "purpose": "CASH", "refName": "ANMOL", "team": "MEENAKSHI", "location": "CHANDIGARH", "pkg": 40000, "converted": "YES", "paymentMode": "CASH", "loanBy": null, "receivable": 40000, "received": 5000, "pending": 35000, "paidTo": "PARTNER", "surgery": "PENDING", "partnerShare": null, "ryanShare": null, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 197, "name": "Ramiz", "date": "21-11-2026", "phone": "92967 95381", "purpose": "CONSULT", "refName": "LOVELY", "team": "BHARAT SIR", "location": "JAMSHEDPUR", "pkg": 65000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Consultation is done . Package amount after discount is 65k. 3 foc prp is given. Will let us know soon."},
  {"row": 198, "name": "Zafar", "date": "21-11-2026", "phone": "99183 24380", "purpose": "CONSULT", "refName": "NEETU", "team": "MUSKAN", "location": "LUCKNOW", "pkg": null, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 199, "name": "Vishal Sharma", "date": "21-11-2026", "phone": "7096560748", "purpose": "CONSULT", "refName": "MUSKAN SAHU", "team": "ROHIT", "location": "AHEMDABAD", "pkg": 70000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Cibil low. loan rejected. next month plan."},
  {"row": 200, "name": "Farooq Ansari", "date": "21-11-2026", "phone": "7383679069", "purpose": "CONSULT", "refName": "HIMANSHU", "team": "ROHIT", "location": "AHEMDABAD", "pkg": 65000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Consultation done given him 65k rate wants to get it done on emi will come with his father on Monday 12:00 pm for finalising the date , he will process the loan and blood test the same day , no deposit given so cordinate accordingly"},
  {"row": 201, "name": "Akshy panday", "date": "21-11-2026", "phone": "9033260023", "purpose": "CONSULT", "refName": "KAJAL", "team": null, "location": "AHEMDABAD", "pkg": 65000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Consultation done given him 65k rate will be getting his transplant done next month, will pay by cash or upi, blood reports will be done by 28, no deposit given"},
  {"row": 202, "name": "S.k Nurislam", "date": "21-11-2026", "phone": "83889 30629", "purpose": "CONSULT", "refName": "PRATIKSHA", "team": "MANISHA", "location": "KOLKATA", "pkg": 40000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Ye pt ko Dr. Siddharth Sir ki suggested hairline pasnd nhi aayi Woh apni preferred hairline chahte h jo natural nahi lag rahi tho pt apne ghr pe discuss karenge uske bd confirm karenge."},
  {"row": 203, "name": "Vijay", "date": "22-11-2026", "phone": "73020 23673", "purpose": "CONSULT", "refName": "AJAY", "team": "MANISHA", "location": "CHANDIGARH", "pkg": 65000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "65k dhi . Plan after Christmas or New year between . Emi nhi karwayenge direct full payment krenge us time"},
  {"row": 204, "name": "Ashok Kumar", "date": "22-11-2026", "phone": "7878038295", "purpose": "CONSULT", "refName": "ANU", "team": "MANISHA", "location": "AHEMDABAD", "pkg": 65000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Consultation done given him 65k rate will be getting his transplant done 6th Dec, Pt will come back to the clinic next Sunday for blood test and payment"},
  {"row": 205, "name": "Tanmay Ahmed", "date": "22-11-2026", "phone": "8910331565", "purpose": "CONSULT", "refName": "TANIYA", "team": "MANISHA", "location": "KOLKATA", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Pt interested h but pt ko abhi nhi karana h unhe sochne ka time chahiye kuch din bd taniya ji ko bata denge aisa bole"},
  {"row": 206, "name": "Raju", "date": "22-11-2026", "phone": "9332961638", "purpose": "CONSULT", "refName": "NIKKI KUMARI", "team": "MANISHA", "location": "KOLKATA", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 207, "name": "Kailash", "date": "22-11-2026", "phone": "9373089177", "purpose": "CONSULT", "refName": "PREETI RAW", "team": "ROHIT", "location": "PUNE", "pkg": 60000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "60k pkg given pt prp keliye ane wala hai pehle next week"},
  {"row": 208, "name": "Dileep patel", "date": "22-11-2026", "phone": "9909915771", "purpose": "CONSULT", "refName": "ANMOL", "team": "MEENAKSHI", "location": "AHEMDABAD", "pkg": 55000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Consultation done given him 55k rate with discount. Pt will come on Tuesday for blood report and deposit amount would be doing ht post 9th of December, doesn't want emi, payment will be done by cash/ Upi"},
  {"row": 209, "name": "Kundan", "date": "22-11-2026", "phone": "7004686388", "purpose": "LOAN", "refName": "JYOTI YADAV", "team": "RAHUL", "location": "PATNA", "pkg": 60000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "FIBE", "receivable": 53061, "received": 53061, "pending": 0, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": 20000, "ryanShare": 33061, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 210, "name": "Dipak verma", "date": "23-11-2026", "phone": "6351225618", "purpose": "LOAN", "refName": "SUDHA SHARMA", "team": "MEENAKSHI", "location": "AHEMDABAD", "pkg": 50000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "BAJAJ", "receivable": 43544, "received": 43544, "pending": 0, "paidTo": "PARTNER", "surgery": "PENDING", "partnerShare": 26800, "ryanShare": 16744, "payIn": 16744, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 211, "name": "Faizal", "date": "23-11-2026", "phone": "7359400362", "purpose": "CONSULT", "refName": "SHIVAM", "team": "MANISHA", "location": "AHEMDABAD", "pkg": 65000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Pt came only for inquiries, will undergo surgery after 4-5 months"},
  {"row": 212, "name": "Asfak shaikh", "date": "23-11-2026", "phone": "9574125662", "purpose": "CONSULT", "refName": "LOVELY", "team": "BHARAT SIR", "location": "AHEMDABAD", "pkg": 65000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Consultation done with pt given him 65k rate, pt will undergo the surgery next month. Pt will get both the loan and blood report done the day after tomorrow. No deposit given"},
  {"row": 213, "name": "Manish kumar", "date": "23-11-2026", "phone": "9570057151", "purpose": "CONSULT", "refName": "MUSKAN SAHU", "team": "ROHIT", "location": "RANCHI", "pkg": 55000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "online consult done. given a pkg of 55k. will visit in December."},
  {"row": 214, "name": "Mohsin", "date": "23-11-2026", "phone": "9426729375", "purpose": "CONSULT", "refName": "SHIVAM", "team": "MANISHA", "location": "AHEMDABAD", "pkg": 70000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Consultation done with PT given him 70k rate, patient will undergo the surgery next month, pt doesn't want emi, payment will be done by cash/ Upi. No deposit given Petient will inform after discussing with family"},
  {"row": 215, "name": "Rahul soni", "date": "23-11-2026", "phone": "9461442597", "purpose": "CONSULT", "refName": "ANIKET SAKET", "team": "MEENAKSHI", "location": "JAIPUR", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "PKG 50K. Will tell soon."},
  {"row": 216, "name": "Md. Imran", "date": "23-11-2026", "phone": "9353625687", "purpose": "LOAN", "refName": "HARSH", "team": "MEENAKSHI", "location": "BANGALORE", "pkg": 60000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "BAJAJ", "receivable": 54489, "received": 24489, "pending": 30000, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": 25000, "ryanShare": 29489, "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 217, "name": "Zulfiqar Hussain", "date": "23-11-2026", "phone": "9516118570", "purpose": "CONSULT", "refName": "MANSI", "team": "BHARAT SIR", "location": "BHOPAL", "pkg": null, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Pt ko ht nhi krvana hai unke hair thin the esliye sir ne uske according treatment suggest kr diya hai"},
  {"row": 218, "name": "Salman", "date": "23-11-2026", "phone": "9727201240", "purpose": "CONSULT", "refName": "SUDHA SHARMA", "team": "MEENAKSHI", "location": "AHEMDABAD", "pkg": 60000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "patient plans to undergo the surgery after Ramadan. They will discuss with their family and get back to us within 1–2 days. They are expecting a discount of 60k has already been offered."},
  {"row": 219, "name": "Annu bisht", "date": "23-11-2026", "phone": "8077196802", "purpose": "CONSULT", "refName": "ANU", "team": "MANISHA", "location": "DEHRADUN", "pkg": 42000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "42 k package diya sir ne. Ghar m discuss karke btayenge"},
  {"row": 220, "name": "Sanjeev", "date": "23-11-2026", "phone": "9425601778", "purpose": "CONSULT", "refName": "LOVELY", "team": "BHARAT SIR", "location": "BHOPAL", "pkg": 60000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "60k packege abhi enquiry lene aaye the plan krege to btayege"},
  {"row": 221, "name": "Yash", "date": "23-11-2026", "phone": "7990179374", "purpose": "CONSULT", "refName": "VINEET", "team": "MANISHA", "location": "AHEMDABAD", "pkg": 70000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "70k rate, patient will give the blood test and deposit on the same day and will undergo the surgery next month. PT doesn't want emi, payment will be done by cash/ Upi. No deposit given"},
  {"row": 222, "name": "Aliya", "date": "23-11-2026", "phone": "9045240210", "purpose": "CASH", "refName": "ANMOL", "team": "MEENAKSHI", "location": "CHANDIGARH", "pkg": 40000, "converted": "YES", "paymentMode": "CASH", "loanBy": null, "receivable": 40000, "received": 35000, "pending": 0, "paidTo": "PARTNER", "surgery": "DONE", "partnerShare": 26000, "ryanShare": 14000, "payIn": 14000, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 223, "name": "Prem Kumar", "date": "23-11-2026", "phone": "9525382748", "purpose": "LOAN", "refName": "MAMTA", "team": "MANISHA", "location": "PATNA", "pkg": 45000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "FIBE", "receivable": 39796, "received": 39796, "pending": 0, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": 20000, "ryanShare": 19796, "payIn": null, "paidIn": null, "payOut": 20000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 224, "name": "Masir alam", "date": "24-11-2026", "phone": "8797245005", "purpose": "CONSULT", "refName": "NISHA RAJPUT", "team": "BHARAT SIR", "location": "KOLKATA", "pkg": 55000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "PKG maine inko 55k bola h EMI mai karana h inhe but jan mai bole h tho Dec ke end mai aake EMI process krwa lenge aisa bole pt"},
  {"row": 225, "name": "Papai mondal", "date": "24-11-2026", "phone": "9330699471", "purpose": "BOOKING", "refName": "RISHAB", "team": "BHARAT SIR", "location": "KOLKATA", "pkg": 40000, "converted": "YES", "paymentMode": "CASH", "loanBy": null, "receivable": 40000, "received": 500, "pending": 39500, "paidTo": "PARTNER", "surgery": "PENDING", "partnerShare": null, "ryanShare": null, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 226, "name": "Dileep patel", "date": "24-11-2026", "phone": "9909915771", "purpose": "BOOKING", "refName": "HARSH", "team": "MEENAKSHI", "location": "AHEMDABAD", "pkg": 55000, "converted": "YES", "paymentMode": "CASH", "loanBy": null, "receivable": 55000, "received": 5000, "pending": 50000, "paidTo": "PARTNER", "surgery": "PENDING", "partnerShare": null, "ryanShare": null, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "OT ON 11/12/2026"},
  {"row": 227, "name": "Arjun Singh", "date": "25-11-2026", "phone": "8127171464", "purpose": "CONSULT", "refName": "ANMOL", "team": "MEENAKSHI", "location": "LUCKNOW", "pkg": null, "converted": null, "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 228, "name": "Mohsin", "date": "25-11-2026", "phone": "9426729375", "purpose": "LOAN", "refName": "SHIVAM", "team": "MANISHA", "location": "AHEMDABAD", "pkg": 55000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "FIBE", "receivable": 48639, "received": 48639, "pending": 0, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": 26800, "ryanShare": 21839, "payIn": null, "paidIn": null, "payOut": 26800, "paidOut": null, "balance": null, "remarks": null},
  {"row": 229, "name": "Papai mondal", "date": "25-11-2026", "phone": "9330699471", "purpose": "BOOKING", "refName": "RISHAB", "team": "BHARAT SIR", "location": "KOLKATA", "pkg": 40000, "converted": "YES", "paymentMode": "CASH", "loanBy": null, "receivable": 39500, "received": 4500, "pending": 35000, "paidTo": "PARTNER", "surgery": "PENDING", "partnerShare": null, "ryanShare": null, "payIn": 5000, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 230, "name": "Hemant", "date": "25-11-2026", "phone": "9825978776", "purpose": "CONSULT", "refName": "PRATIKSHA", "team": "MANISHA", "location": "AHEMDABAD", "pkg": 65000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Consultation done with PT given him 65k rate, will discuss with their family and get back to us within 1–2 days, pt came only for inquiry."},
  {"row": 231, "name": "Prashant", "date": "25-11-2026", "phone": "9826911020", "purpose": "BOOKING", "refName": "DISHA", "team": "MEENAKSHI", "location": "INDORE", "pkg": 50000, "converted": "YES", "paymentMode": "UPI", "loanBy": null, "receivable": 45472, "received": 45472, "pending": 0, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": 25000, "ryanShare": 21472, "payIn": 1000, "paidIn": null, "payOut": 25000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 232, "name": "Hardevsinh", "date": "25-11-2026", "phone": "9898833196", "purpose": "LOAN", "refName": "NISHA RAJPUT", "team": "BHARAT SIR", "location": "AHEMDABAD", "pkg": 60000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "FIBE", "receivable": 53061, "received": 53061, "pending": 0, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": 26800, "ryanShare": 26261, "payIn": null, "paidIn": null, "payOut": 26800, "paidOut": null, "balance": null, "remarks": null},
  {"row": 233, "name": "Suresh", "date": "26-11-2026", "phone": "9340638039", "purpose": "LOAN", "refName": "ANMOL", "team": "MEENAKSHI", "location": "INDORE", "pkg": 45000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "BAJAJ", "receivable": 37737, "received": 37737, "pending": 0, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": 25000, "ryanShare": 12737, "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 234, "name": "Vinod", "date": "26-11-2026", "phone": "7000268472", "purpose": "LOAN", "refName": "ANMOL", "team": "MEENAKSHI", "location": "INDORE", "pkg": 45000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "BAJAJ", "receivable": 37737, "received": 37737, "pending": 0, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": 25000, "ryanShare": 12737, "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 235, "name": "Dhananjay", "date": "26-11-2026", "phone": "78985 44848", "purpose": "CONSULT", "refName": "DISHA", "team": "MUSKAN", "location": "RANCHI", "pkg": 56000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": null, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": null, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "OT plan in December"},
  {"row": 236, "name": "Jivali Soni", "date": "26-11-2026", "phone": "9724914365", "purpose": "CONSULT", "refName": "ANJALI SINGH", "team": "CORE TEAM", "location": "AHEMDABAD", "pkg": 70000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": null, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": null, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Consultation done with PT given him 70k rate, pt came only for inquiry, will undergo the surgery after 3 - 4 month, will go with EMI"},
  {"row": 237, "name": "Rakesh pal", "date": "26-11-2026", "phone": "9827226168", "purpose": "CONSULT", "refName": "NIKKI KUMARI", "team": "MANISHA", "location": "INDORE", "pkg": 55000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": null, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": null, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Plan in december"},
  {"row": 238, "name": "Praduman", "date": "27-11-2026", "phone": "9824756194", "purpose": "LOAN", "refName": "ANAMIKA KUMARI", "team": "MEENAKSHI", "location": "AHEMDABAD", "pkg": 60000, "converted": "YES", "paymentMode": null, "loanBy": "BAJAJ", "receivable": 50127, "received": 50127, "pending": 0, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": 26800, "ryanShare": 23327, "payIn": null, "paidIn": null, "payOut": 26800, "paidOut": null, "balance": null, "remarks": "Will discuss at home and tell by tomorrow"},
  {"row": 239, "name": "Dharam", "date": "27-11-2026", "phone": "8830867543", "purpose": "CONSULT", "refName": "NIKKI KUMARI", "team": "MANISHA", "location": "AHEMDABAD", "pkg": 65000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Loan Rejected from all companies"},
  {"row": 240, "name": "Anand", "date": "27-11-2026", "phone": "8160719938", "purpose": "CONSULT", "refName": "MANISHA", "team": "MEENAKSHI", "location": "AHEMDABAD", "pkg": 65000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Will let us know in 1-2 days. Planning for ot in next week."},
  {"row": 241, "name": "Kewal", "date": "27-11-2026", "phone": "8770592839", "purpose": "CONSULT", "refName": "HARSH", "team": "MEENAKSHI", "location": "BHOPAL", "pkg": 45000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Will tell us soon."},
  {"row": 242, "name": "Dhirendra", "date": "27-11-2026", "phone": "9992000912", "purpose": "CONSULT", "refName": "NISHA RAJPUT", "team": "BHARAT SIR", "location": "PATNA", "pkg": 50000, "converted": "YES", "paymentMode": "CASH", "loanBy": null, "receivable": 50000, "received": 2000, "pending": 48000, "paidTo": "PARTNER", "surgery": "PENDING", "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 243, "name": "Abhishek", "date": "27-11-2026", "phone": "7634908029", "purpose": "CONSULT", "refName": "VINEET", "team": "MANISHA", "location": "JAMSHEDPUR", "pkg": null, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "HT not required. Had dandruff issue only."},
  {"row": 244, "name": "Niranjan", "date": "27-11-2026", "phone": "9983021999", "purpose": "CONSULT", "refName": "ANIKET SAKET", "team": "MEENAKSHI", "location": "AHEMDABAD", "pkg": null, "converted": null, "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 245, "name": "Sahil khan", "date": "27-11-2026", "phone": "8619934285", "purpose": "LOAN", "refName": "ANU", "team": "MANISHA", "location": "JAIPUR", "pkg": 48000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "FIBE", "receivable": 42449, "received": 42449, "pending": 0, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": 20000, "ryanShare": 22449, "payIn": 500, "paidIn": null, "payOut": 20000, "paidOut": null, "balance": null, "remarks": "Loan done pt."},
  {"row": 246, "name": "Rithik kumar", "date": "28-11-2026", "phone": "9905446374", "purpose": "LOAN", "refName": "NIKITA YADAV", "team": "CORE TEAM", "location": "RANCHI", "pkg": 60000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "BAJAJ", "receivable": 49547, "received": 49547, "pending": 0, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": 25000, "ryanShare": 24547, "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 247, "name": "Subodh", "date": "28-11-2026", "phone": "6206894581", "purpose": "LOAN", "refName": "ANU", "team": "MANISHA", "location": "PATNA", "pkg": 50000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "FIBE", "receivable": 44218, "received": 44218, "pending": 0, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": 20000, "ryanShare": 24218, "payIn": null, "paidIn": null, "payOut": 20000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 248, "name": "Ashok", "date": "28-11-2026", "phone": "7878038295", "purpose": "LOAN", "refName": "AJAY", "team": "MANISHA", "location": "AHEMDABAD", "pkg": 55000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "FIBE", "receivable": 48639, "received": 48639, "pending": 0, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": 26800, "ryanShare": 21839, "payIn": null, "paidIn": null, "payOut": 26800, "paidOut": null, "balance": null, "remarks": null},
  {"row": 249, "name": "Rajvir sharma", "date": "28-11-2026", "phone": "9931478027", "purpose": "LOAN", "refName": "ANIKET SAKET", "team": "MEENAKSHI", "location": "PATNA", "pkg": 55000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "BAJAJ", "receivable": 46774, "received": 46774, "pending": 0, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": 20000, "ryanShare": 26774, "payIn": null, "paidIn": null, "payOut": 20000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 250, "name": "Samim Gazi", "date": "28-11-2026", "phone": "9346436737", "purpose": "PRP+CASH", "refName": "JATIN", "team": "ROHIT", "location": "KOLKATA", "pkg": 4000, "converted": "YES", "paymentMode": "CASH", "loanBy": null, "receivable": 2000, "received": 2000, "pending": 0, "paidTo": "PARTNER", "surgery": "PENDING", "partnerShare": 2000, "ryanShare": 2000, "payIn": 2000, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 251, "name": "Vaishivik vyas", "date": "28-11-2026", "phone": "8866458232", "purpose": "CONSULT", "refName": "ANAMIKA KUMARI", "team": "MEENAKSHI", "location": "AHEMDABAD", "pkg": 45000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": null, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": null, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Will come on monday for booking"},
  {"row": 252, "name": "Abhijit", "date": "28-11-2026", "phone": "8971155090", "purpose": "CONSULT", "refName": "SHEETAL KUMARI", "team": "BHARAT SIR", "location": "BANGALORE", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": null, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": null, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "I have given the quotation of 50k after all the discounts and negotiation he was demanding for more discount so he said he needs leave for 7 days to rest .. Will take permission from his management and share the documents by 7pm today in the evening.."},
  {"row": 253, "name": "Rounit", "date": "28-11-2026", "phone": "7632867070", "purpose": "CONSULT", "refName": "LOVELY", "team": "BHARAT SIR", "location": "AHEMDABAD", "pkg": 65000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": null, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": null, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Consultation done with PT given him 65k rate, will undergo the surgery next month no deposit given, pt will go with EMI. When the surgery is fixed, we will give fixed rate."},
  {"row": 254, "name": "Rajeev", "date": "28-11-2026", "phone": "8240576391", "purpose": "CONSULT", "refName": "SHAHEEN", "team": "BHARAT SIR", "location": "KOLKATA", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": null, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": null, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Mam pt Army mai h tho 6 din ke liye aaye the kuch personal reason ke wajah se aur inko 4th Dec ko wapis Jana h phir woh 1 month bd aayenge tb Hair transplant karayenge PKG inka 50k bole h sir."},
  {"row": 255, "name": "Sanjeev", "date": "28-11-2026", "phone": "9425601778", "purpose": "CONSULT", "refName": "LOVELY", "team": "BHARAT SIR", "location": "BHOPAL", "pkg": 60000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": null, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": null, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Ghar pe baat karke bataenge"},
  {"row": 256, "name": "Mohammad Ali", "date": "28-11-2026", "phone": "9765088453", "purpose": "CONSULT", "refName": "NANCY", "team": "BHARAT SIR", "location": "PUNA", "pkg": 45000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Pt ne loan ke liye mna kardiya tha 45k PKG . 6-7 m aayenge for the blood test."},
  {"row": 257, "name": "Rehan", "date": "29-11-2026", "phone": "7359857507", "purpose": "BOOKING", "refName": "SHIVAM", "team": "MANISHA", "location": "AHEMDABAD", "pkg": 50000, "converted": "YES", "paymentMode": "CASH", "loanBy": null, "receivable": 50000, "received": 8000, "pending": 42000, "paidTo": "PARTNER", "surgery": "PENDING", "partnerShare": null, "ryanShare": null, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 258, "name": "Suvodip", "date": "29-11-2026", "phone": "8240609935", "purpose": "CONSULT", "refName": "SUDHA SHARMA", "team": "MEENAKSHI", "location": "KOLKATA", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 259, "name": "Varinder kumar", "date": "29-11-2026", "phone": "8054420038", "purpose": "CONSULT", "refName": "DISHA", "team": "MEENAKSHI", "location": "CHANDIGARH", "pkg": null, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 260, "name": "Syed Fardeen", "date": "29-11-2026", "phone": "9844661334", "purpose": "BOOKING", "refName": "NIKITA YADAV", "team": "CORE TEAM", "location": "BANGALORE", "pkg": 35000, "converted": "YES", "paymentMode": "UPI", "loanBy": null, "receivable": 35000, "received": 5000, "pending": 30000, "paidTo": "PARTNER", "surgery": "PENDING", "partnerShare": 17500, "ryanShare": 17500, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 261, "name": "Chauhan viredrasinh", "date": "29-11-2026", "phone": "8849796612", "purpose": "CONSULT", "refName": "ANU", "team": "MANISHA", "location": "AHEMDABAD", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Pkg given 50k. Will share documents for loan tomorrow."},
  {"row": 262, "name": "Bhankhodiya jayesh", "date": "29-11-2026", "phone": "9313578267", "purpose": "CONSULT", "refName": "ANU", "team": "MANISHA", "location": "AHEMDABAD", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Pkg given 50k. Will plan HT in 3-4 months."},
  {"row": 263, "name": "Rahul", "date": "29-11-2026", "phone": "8140294489", "purpose": "CONSULT", "refName": "TANNU NIRWAN", "team": "BHARAT SIR", "location": "AHEMDABAD", "pkg": 65000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Consultation done with PT given 65k rate, but pt doesn't need hair transplant and just came for inquiry."},
  {"row": 264, "name": "Hitesh", "date": "29-11-2026", "phone": "8982319435", "purpose": "CONSULT", "refName": "MAMTA", "team": "MANISHA", "location": "INDORE", "pkg": 45000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "45k pkg given. Will plan ot in 3-4 days. Will pay in cash."},
  {"row": 265, "name": "Akshay", "date": "29-11-2026", "phone": "9687852532", "purpose": "CONSULT", "refName": "AJAY", "team": "MANISHA", "location": "AHEMDABAD", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Consultation done with PT given 65k rate, 50k rate given by Ryan, blood test is pending, pt will go with emi, came for inquiry, will discuss with their family and get back to us within 1 - 2 days"},
  {"row": 266, "name": "Pawan Jadhav", "date": "29-11-2026", "phone": "62668 68633", "purpose": "CONSULT", "refName": "BHUMI", "team": "BHARAT SIR", "location": "INDORE", "pkg": 48000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Ghar pe discuss karke bataenge"},
  {"row": 267, "name": "Shivam", "date": "29-11-2026", "phone": "8858105937", "purpose": "CONSULT", "refName": "VINEET", "team": "MANISHA", "location": "LUCKNOW", "pkg": 50000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Ghar pe discuss karke bataenge"},
  {"row": 268, "name": "Shiva", "date": "29-11-2026", "phone": "9334814810", "purpose": "CONSULT", "refName": "ABHIJEET", "team": "MANISHA", "location": "JAMSHEDPUR", "pkg": 78000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Patient is going out of india on 2nd or 3 rd next month so he will let us know after that"},
  {"row": 269, "name": "Shubham", "date": "29-11-2026", "phone": "7024361413", "purpose": "CONSULT", "refName": "AJAY", "team": "MANISHA", "location": "INDORE", "pkg": null, "converted": null, "paymentMode": null, "loanBy": null, "receivable": null, "received": null, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 270, "name": "Karmakar", "date": "29-11-2026", "phone": "6291509164", "purpose": "CONSULT", "refName": "MANMEET", "team": "BHARAT SIR", "location": "KOLKATA", "pkg": 60000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Inko PKG 60k boli hun but pt serious nhi h Hair transplant ke liye bole 2-3 mahine bd karaounga. Maine socha ek brr jaake baat krr leta hun dekhta hun kya hota h"},
  {"row": 271, "name": "Hariom", "date": "29-11-2026", "phone": "9039990311", "purpose": "CONSULT", "refName": "SUDHA SHARMA", "team": "MEENAKSHI", "location": "INDORE", "pkg": 45000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Visited. Pkg 45k. Will tell within a week."},
  {"row": 272, "name": "Vipul Gupta", "date": "29-11-2026", "phone": "7987583196", "purpose": "CONSULT", "refName": "YASH", "team": "ROHIT", "location": "INDORE", "pkg": 45000, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Will come again tomorrow."},
  {"row": 273, "name": "Varinder kumar", "date": "29-11-2026", "phone": "8054420038", "purpose": "CONSULT", "refName": "DISHA", "team": "MEENAKSHI", "location": "CHANDIGARH", "pkg": null, "converted": "NO", "paymentMode": null, "loanBy": null, "receivable": 0, "received": 0, "pending": 0, "paidTo": null, "surgery": null, "partnerShare": null, "ryanShare": 0, "payIn": null, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Donor area very weak. HT not possible."},
  {"row": 274, "name": "Vinod", "date": "29-11-2026", "phone": "9625208168", "purpose": "LOAN", "refName": "DIVYA", "team": "MUSKAN", "location": "CHANDIGARH", "pkg": 70000, "converted": "YES", "paymentMode": "LOAN", "loanBy": "FIBE", "receivable": 61905, "received": 61905, "pending": 0, "paidTo": "RYAN", "surgery": "PENDING", "partnerShare": 26000, "ryanShare": 35905, "payIn": null, "paidIn": null, "payOut": 26000, "paidOut": null, "balance": null, "remarks": null}
];

// ================================ CLI =====================================

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name, fallback = "") => {
  const hit = [...args].reverse().find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const optAll = (name) => args.filter((a) => a.startsWith(`--${name}=`)).map((a) => a.slice(name.length + 3));

const COMMIT = flag("commit");
const CONFIRM_PHRASE = "SETTLE_COLLAB_SHEET";
const VERBOSE = flag("verbose");
const ONLY_PHONE = opt("only-phone");
const EPS = 1; // ₹1 tak ka farak ignore

// ================================ CONFIG ==================================

const branchMap = Object.fromEntries(COLLAB_BRANCHES.map((b) => [b.toUpperCase(), b]));
Object.assign(branchMap, {
  AHEMDABAD: "Ahmedabad",
  AHMADABAD: "Ahmedabad",
  BANGALORE: "Bengaluru",
  BANGLORE: "Bengaluru",
  PUNA: "Pune",
  JAMSHEDPUR: null, // collab branch nahi — --map-branch=JAMSHEDPUR:<Branch>
});
for (const pair of optAll("map-branch")) {
  const [from, to] = pair.split(":").map((s) => s.trim());
  if (!from || !to || !COLLAB_BRANCHES.includes(to)) {
    console.error(`--map-branch=${pair} galat hai. Format LOCATION:Branch, Branch inme se: ${COLLAB_BRANCHES.join(", ")}`);
    process.exit(1);
  }
  branchMap[from.toUpperCase()] = to;
}

const CONFIG = {
  month: 11,
  year: 2026,
  tag: opt("tag", "NOVSHEET"),
  branchMap,
  procedure: opt("procedure", "Sapphire FUE"),
  setSurgeryDate: !flag("no-surgery-date"),
  expectedDb: opt("expect-db", "test"),
  usAccounts: {
    fibe_loan: { receiptMode: "Fibe Statement", furtherMode: "Fibe Loan" },
    bajaj_loan: { receiptMode: "Bajaj Statement", furtherMode: "Bajaj Loan" },
    cash: { receiptMode: "In Cash", furtherMode: opt("cash-account", "Cash Book") },
    upi: { receiptMode: opt("upi-receipt-mode", ""), furtherMode: opt("upi-account", "") },
    card: { receiptMode: "", furtherMode: opt("card-account", "") },
  },
  settlement: {
    mode: opt("settle-mode", "banking"),
    receiptMode: opt("settle-receipt-mode", ""),
    furtherMode: opt("settle-account", ""),
  },
  actor: { name: "Collab Sheet Import", email: "admin@ryanclinic.com", branch: "All" },
  // November se pehle ke cases: settle (open payable/receivable ka settlement + status SETTLED) | status (sirf status) | off
  preMonth: opt("pre-nov", "settle"),
  preMonthDate: null,
};
{
  const m = opt("pre-nov-date", "31-10-2026").match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
  if (!m) {
    console.error("--pre-nov-date DD-MM-YYYY format mein do");
    process.exit(1);
  }
  CONFIG.preMonthDate = new Date(Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1]), 6, 30));
}
if (!["settle", "status", "off"].includes(CONFIG.preMonth)) {
  console.error("--pre-nov settle | status | off mein se do");
  process.exit(1);
}
// Sheet ke mahine ki shuruaat (IST midnight)
const MONTH_START = new Date(Date.UTC(CONFIG.year, CONFIG.month - 1, 1) - 330 * 60 * 1000);

const VALID_PROCEDURES = ["Sapphire FUE", "DHI", "Turkish DHI", "Beard Transplant", "PRP", "Alopecia", "Headwash", "Canacot", "Mesotherapy", "GFC", "Medicine", "Other"];
const SETTLEMENT_MODES = ["upi", "cash", "card", "banking", "other"];
const CLINIC_MODES = ["upi", "cash", "card", "banking", "bajaj_loan", "fibe_loan", "other"];
const US_METHODS = ["cash", "upi", "card", "bajaj_loan", "fibe_loan"];

// ============================== HELPERS ===================================

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const rupee = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" }) : "—");
const csvCell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
const clean = (v) => (v === null || v === undefined ? "" : String(v).replace(/\s+/g, " ").trim());
const upper = (v) => clean(v).toUpperCase();

function num(v) {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const n = Number(String(v).replace(/[₹,\s]/g, ""));
  return Number.isFinite(n) ? n : null;
}
const pos = (v) => {
  const n = num(v);
  return n && n > 0 ? n : 0;
};

// "DD-MM-YYYY" → Date (12:00 IST). sheetMonthOnly → sirf sheet ke mahine ki date
function parseDate(s, { sheetMonthOnly }) {
  const match = clean(s).match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (!match) return { date: null, issue: s ? `Date samajh nahi aayi: "${s}"` : "Date khali hai" };
  let d = Number(match[1]);
  let m = Number(match[2]);
  const y = Number(match[3]);
  if (sheetMonthOnly) {
    if (m !== CONFIG.month && d === CONFIG.month) [m, d] = [d, m];
    if (m !== CONFIG.month || y !== CONFIG.year) return { date: null, issue: `Date ${s} sheet ke mahine ki nahi` };
  }
  return { date: new Date(Date.UTC(y, m - 1, d, 6, 30)), issue: null };
}

function purposeKind(p) {
  const s = upper(p).replace("COSNULT", "CONSULT");
  if (s.startsWith("PENDING CLEAR")) return "PENDING_CLEAR";
  if (s.includes("CONSULT")) return "CONSULT";
  if (s === "LOAN") return "LOAN";
  if (s === "SURGERY") return "SURGERY";
  if (s === "BOOKING") return "BOOKING";
  if (s.includes("PRP")) return "PRP";
  if (s === "CASH" || s === "UPI") return "PAYMENT";
  return s ? "OTHER" : "UNKNOWN";
}

function methodFor(paymentMode, loanBy) {
  const mode = upper(paymentMode);
  const lender = upper(loanBy);
  const loanMethod = lender === "FIBE" ? "fibe_loan" : lender === "BAJAJ" ? "bajaj_loan" : null;

  if (!mode) {
    if (loanMethod) return { method: loanMethod, mixed: false, issue: null, note: `mode khali, LOAN BY ${lender} → ${loanMethod}` };
    return { method: null, mixed: false, issue: "Payment mode khali hai" };
  }
  if (mode.includes("+")) return { method: loanMethod, mixed: true, issue: `Mixed mode "${mode}" — amount split nahi pata` };
  if (mode === "LOAN") {
    if (!loanMethod) return { method: null, mixed: false, issue: `Loan hai par LOAN BY "${clean(loanBy)}" pata nahi` };
    return { method: loanMethod, mixed: false, issue: null };
  }
  if (mode === "CASH") return { method: "cash", mixed: false, issue: null };
  if (mode === "UPI") return { method: "upi", mixed: false, issue: null };
  if (mode === "CARD") return { method: "card", mixed: false, issue: null };
  return { method: null, mixed: false, issue: `Payment mode "${mode}" pehchana nahi` };
}

// ---- name match: "ADIL" ~ "Adil khan", "Sk Nurislam" ~ "S.k Nurislam" ----
const lettersOnly = (s) => clean(s).toLowerCase().replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim();
function levenshtein(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
}
function sameName(a, b) {
  const x = lettersOnly(a).replace(/ /g, "");
  const y = lettersOnly(b).replace(/ /g, "");
  if (!x || !y) return true;
  if (x === y || x.startsWith(y) || y.startsWith(x)) return true;
  const fx = lettersOnly(a).split(" ")[0];
  const fy = lettersOnly(b).split(" ")[0];
  if (fx && fy && (fx === fy || levenshtein(fx, fy) <= 2)) return true;
  return levenshtein(x, y) <= 2;
}

// =========================== PLANNING (pure) ==============================
// Sheet ka matlab:
//   PAKAGE                 gross package
//   RECEIVABLE / PENDING   net chargeable (package − loan charges) / baaki
//   RECEIVED               IS ROW ki collection (incremental)
//   PAID TO RYAN           US  ·  PARTNER / CLINIC → CLINIC
//   PARTNER + RYAN SHARE   net chargeable ka split
//   PAID IN / PAID OUT     asli settlement (THEY_PAID / WE_PAID)
//   PAY IN / PAY OUT / BALANCE   sirf expectation — CRM khud derive karta hai

function normalizeRow(o) {
  const issues = [];
  const name = clean(o.name);
  const phoneRaw = clean(o.phone);
  const phone = normalizePhone(phoneRaw);
  if (!phone || phone.length !== 10) issues.push(`Phone "${phoneRaw}" valid 10-digit number nahi`);
  if (!name) issues.push("Patient name khali hai");

  const { date, issue } = parseDate(o.date, { sheetMonthOnly: true });
  if (issue) issues.push(issue);

  const locationKey = upper(o.location);
  const clinic = Object.prototype.hasOwnProperty.call(CONFIG.branchMap, locationKey) ? CONFIG.branchMap[locationKey] : null;
  const paidToRaw = upper(o.paidTo);
  const paidTo = paidToRaw === "RYAN" ? "US" : ["PARTNER", "CLINIC"].includes(paidToRaw) ? "CLINIC" : null;
  const pay = methodFor(o.paymentMode, o.loanBy);

  return {
    rowNo: o.row,
    name,
    phoneRaw,
    phone,
    date,
    purpose: upper(o.purpose).replace("COSNULT", "CONSULT"),
    kind: purposeKind(o.purpose),
    refName: clean(o.refName),
    team: clean(o.team),
    location: clean(o.location),
    clinic,
    pkg: num(o.pkg),
    converted: upper(o.converted) === "YES",
    paymentMode: upper(o.paymentMode),
    loanBy: upper(o.loanBy),
    method: pay.method,
    mixedMode: pay.mixed,
    methodIssue: pay.issue,
    methodNote: pay.note || null,
    receivable: num(o.receivable),
    received: pos(o.received),
    pending: num(o.pending),
    paidToRaw,
    paidTo,
    surgery: upper(o.surgery),
    partnerShare: pos(o.partnerShare),
    ryanShare: num(o.ryanShare),
    payIn: pos(o.payIn),
    paidIn: pos(o.paidIn),
    payOut: pos(o.payOut),
    paidOut: pos(o.paidOut),
    balance: num(o.balance),
    remarks: clean(o.remarks),
    issues,
  };
}

function clinicShareDefaults(rows) {
  const counts = new Map();
  for (const r of rows) {
    if (!r.clinic || !r.partnerShare || r.kind === "PRP") continue;
    if (!counts.has(r.clinic)) counts.set(r.clinic, new Map());
    const m = counts.get(r.clinic);
    m.set(r.partnerShare, (m.get(r.partnerShare) || 0) + 1);
  }
  const out = {};
  for (const [clinic, m] of counts) out[clinic] = [...m.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
  return out;
}

function planGroup(phone, groupRows, shareDefaults) {
  const review = [];
  const notes = [];
  const skippedRows = [];

  // 1. Ek number pe alag log? (phone unique — ek hi patient ban sakta hai)
  let rows = groupRows;
  const people = [];
  for (const r of groupRows) {
    const p = people.find((x) => sameName(x.name, r.name));
    if (p) p.rows.push(r);
    else people.push({ name: r.name, rows: [r] });
  }
  if (people.length > 1) {
    const convertedPeople = people.filter((p) => p.rows.some((r) => r.converted || r.received > 0));
    const chosen = convertedPeople.length === 1 ? convertedPeople[0] : convertedPeople.length === 0 ? people[0] : null;
    if (!chosen) {
      review.push(`Ek hi number pe ${convertedPeople.length} alag converted patient: ${people.map((p) => p.name).join(", ")}`);
    } else {
      rows = chosen.rows;
      for (const p of people) {
        if (p === chosen) continue;
        for (const r of p.rows) skippedRows.push({ rowNo: r.rowNo, name: r.name, reason: `Number ${phone} "${chosen.name}" ka hai — alag patient nahi ban sakta` });
      }
      notes.push(`Number shared: "${chosen.name}" liya, skip: ${skippedRows.map((s) => `R${s.rowNo} ${s.name}`).join(", ")}`);
    }
  }
  for (const r of rows) for (const i of r.issues) review.push(`R${r.rowNo}: ${i}`);
  for (const r of rows) if (r.methodNote) notes.push(`R${r.rowNo}: ${r.methodNote}`);

  const name = rows.reduce((best, r) => (r.name.length > best.length ? r.name : best), "");
  const firstDate = rows.find((r) => r.date)?.date || null;
  const remarks = [...new Set(rows.map((r) => r.remarks).filter(Boolean))];
  for (const rm of remarks) notes.push(`Remark: ${rm}`);

  // 2. Clinic
  const clinics = [...new Set(rows.map((r) => r.clinic).filter(Boolean))];
  let clinic = null;
  if (clinics.length > 1) review.push(`Ek patient ki alag clinics: ${clinics.join(", ")}`);
  else if (clinics.length === 1) clinic = clinics[0];
  const unmapped = rows.filter((r) => !r.clinic);
  if (unmapped.length) review.push(`Location "${unmapped[0].location || "(khali)"}" koi collab branch nahi — --map-branch=${upper(unmapped[0].location) || "X"}:<Branch> do`);

  // 3. Converted / package
  const convertedRows = rows.filter((r) => r.converted || r.received > 0);
  const converted = convertedRows.length > 0;
  const onlyPendingClear = rows.every((r) => r.kind === "PENDING_CLEAR");
  const pkgRows = rows.filter((r) => r.pkg && r.pkg >= 1000 && r.kind !== "PENDING_CLEAR");
  const pkgValues = [...new Set(pkgRows.map((r) => r.pkg))];
  const pkg = pkgRows.length ? pkgRows[pkgRows.length - 1].pkg : null;
  const pkgReliable = !!pkg;
  if (pkgValues.length > 1) notes.push(`Package rows mein alag: ${pkgValues.map(rupee).join(" / ")} — latest ${rupee(pkg)}`);
  if (onlyPendingClear) notes.push("Sirf PENDING CLEAR — purane mahine ka patient, case CRM mein hona chahiye");
  const procedure = rows.some((r) => r.kind === "PRP") ? "PRP" : CONFIG.procedure;

  // 4. Clinic share + net chargeable
  const shareRow = [...convertedRows].reverse().find((r) => r.partnerShare > 0);
  let clinicShare = shareRow?.partnerShare || null;
  let clinicShareSource = clinicShare ? "sheet" : null;
  if (!clinicShare && converted && clinic && shareDefaults[clinic] && procedure !== "PRP") {
    clinicShare = shareDefaults[clinic];
    clinicShareSource = "inferred";
    notes.push(`Partner share sheet mein nahi — ${clinic} ka common share ${rupee(clinicShare)} maana`);
  }
  const shareTotalRow = [...convertedRows].reverse().find((r) => r.partnerShare > 0 && r.ryanShare !== null);
  const shareTotal = shareTotalRow ? round2(shareTotalRow.partnerShare + shareTotalRow.ryanShare) : null;

  // 5. Collections (+ prior bookings)
  const collections = [];
  for (const r of rows) {
    const prior = PRIOR_COLLECTIONS[r.rowNo];
    if (!prior) continue;
    const { date, issue } = parseDate(prior.date, { sheetMonthOnly: false });
    if (issue) review.push(`PRIOR_COLLECTIONS[${r.rowNo}]: ${issue}`);
    const c = {
      rowNo: r.rowNo,
      date,
      amount: prior.amount,
      collectedBy: prior.collectedBy,
      method: prior.collectedBy === "US" ? prior.method || null : null,
      mode: prior.collectedBy === "CLINIC" ? (CLINIC_MODES.includes(prior.mode) ? prior.mode : "other") : null,
      label: "pichhle mahine ki booking",
      marker: `${CONFIG.tag}-R${r.rowNo}-PRIOR`,
      prior: true,
    };
    if (!["US", "CLINIC"].includes(prior.collectedBy)) review.push(`PRIOR_COLLECTIONS[${r.rowNo}].collectedBy "US" ya "CLINIC" hona chahiye`);
    if (prior.collectedBy === "US" && !US_METHODS.includes(c.method)) {
      review.push(`R${r.rowNo}: pichhli booking ${rupee(prior.amount)} Ryan ke paas — PRIOR_COLLECTIONS[${r.rowNo}].method bharo (cash/upi)`);
    }
    collections.push(c);
  }
  for (const r of convertedRows) {
    if (!(r.received > 0)) continue;
    const c = {
      rowNo: r.rowNo,
      date: r.date,
      amount: r.received,
      collectedBy: r.paidTo,
      method: null,
      mode: null,
      label: `${r.paymentMode || "?"}${r.loanBy ? `/${r.loanBy}` : ""}`,
      marker: `${CONFIG.tag}-R${r.rowNo}`,
      prior: false,
    };
    if (!r.paidTo) review.push(`R${r.rowNo}: ${rupee(r.received)} received par PAID TO "${r.paidToRaw}" pata nahi`);
    else if (r.paidTo === "US") {
      if (r.mixedMode && r.method) notes.push(`R${r.rowNo}: mixed "${r.paymentMode}" — poora ${rupee(r.received)} ${r.method} maana (split sheet mein nahi)`);
      else if (!r.method) review.push(`R${r.rowNo}: Ryan collection ${rupee(r.received)} — ${r.methodIssue || "method nahi"}`);
      c.method = r.method;
    } else {
      c.mode = r.method && CLINIC_MODES.includes(r.method) ? r.method : "other";
      if (r.mixedMode) notes.push(`R${r.rowNo}: partner collection mixed "${r.paymentMode}" — mode "${c.mode}"`);
    }
    collections.push(c);
  }
  collections.sort((a, b) => (a.date?.getTime() || 0) - (b.date?.getTime() || 0) || a.rowNo - b.rowNo);

  const sheetCollected = round2(collections.reduce((s, c) => s + c.amount, 0));
  const pendingRow = [...convertedRows].reverse().find((r) => r.pending !== null);
  const lastPending = pendingRow ? round2(pendingRow.pending) : converted ? 0 : null;
  const sheetNet = round2(sheetCollected + (lastPending || 0));

  let netChargeable = null;
  let netSource = null;
  if (shareTotal) {
    netChargeable = shareTotal;
    netSource = "shares";
  } else if (converted && pkgReliable && !rows.some((r) => r.kind === "PENDING_CLEAR")) {
    netChargeable = sheetNet;
    netSource = "collections";
    const maxReceivable = Math.max(0, ...convertedRows.map((r) => r.receivable || 0));
    const hasPrior = collections.some((c) => c.prior);
    if (!hasPrior && maxReceivable && Math.abs(maxReceivable - sheetNet) > EPS) {
      notes.push(`Receivable ${rupee(maxReceivable)} par collections + pending = ${rupee(sheetNet)}`);
    }
  }

  const priorCollectedRequired = netChargeable !== null ? round2(netChargeable - sheetNet) : null;
  if (priorCollectedRequired !== null && priorCollectedRequired < -EPS) {
    notes.push(`Collections ${rupee(sheetCollected)} + pending ${rupee(lastPending)} = ${rupee(sheetNet)}, share total ${rupee(netChargeable)} se zyada — collections follow honge`);
  }

  let discount = null;
  if (netChargeable !== null && pkgReliable) {
    discount = round2(pkg - netChargeable);
    if (discount < -EPS) review.push(`Shares/net ${rupee(netChargeable)} package ${rupee(pkg)} se zyada`);
    if (discount < 0) discount = 0;
  }
  if (clinicShare && netChargeable !== null && clinicShare - netChargeable > EPS) {
    review.push(`Partner share ${rupee(clinicShare)} net ${rupee(netChargeable)} se zyada`);
  }
  if (converted && pkgReliable && !clinicShare) review.push("Converted hai par partner share na sheet mein, na clinic default");

  // 6. Settlements
  const settlements = [];
  for (const r of rows) {
    if (r.paidIn > 0) settlements.push({ rowNo: r.rowNo, date: r.date, direction: "THEY_PAID", amount: r.paidIn, marker: `${CONFIG.tag}-R${r.rowNo}-IN` });
    if (r.paidOut > 0) settlements.push({ rowNo: r.rowNo, date: r.date, direction: "WE_PAID", amount: r.paidOut, marker: `${CONFIG.tag}-R${r.rowNo}-OUT` });
  }

  const balanceRow = [...rows].reverse().find((r) => r.balance !== null);

  return {
    phone,
    name,
    rowNos: rows.map((r) => r.rowNo),
    clinic,
    visitDate: firstDate,
    purpose: rows[0]?.purpose || "",
    refName: [...rows].reverse().find((r) => r.refName)?.refName || "",
    team: [...rows].reverse().find((r) => r.team)?.team || "",
    remark: remarks[remarks.length - 1] || "",
    converted,
    pkg,
    pkgReliable,
    procedure,
    clinicShare,
    clinicShareSource,
    netChargeable,
    netSource,
    shareTotal,
    discount,
    collections,
    lastPending,
    priorCollectedRequired,
    settlements,
    sheetBalance: balanceRow ? balanceRow.balance : null,
    surgeryDoneDate: rows.find((r) => r.surgery === "DONE")?.date || null,
    review,
    notes,
    skippedRows,
  };
}

function planSheet() {
  const rows = SHEET_ROWS.map(normalizeRow);
  const shareDefaults = clinicShareDefaults(rows);
  const groups = new Map();
  const orphans = [];
  for (const r of rows) {
    if (!r.phone || r.phone.length !== 10) {
      orphans.push(r);
      continue;
    }
    if (!groups.has(r.phone)) groups.set(r.phone, []);
    groups.get(r.phone).push(r);
  }
  for (const list of groups.values()) list.sort((a, b) => (a.date?.getTime() || 0) - (b.date?.getTime() || 0) || a.rowNo - b.rowNo);
  const plans = [...groups.entries()].map(([phone, list]) => planGroup(phone, list, shareDefaults));
  return { plans, orphans, rowsCount: rows.length, shareDefaults };
}

// ================================ MAIN ====================================

let M; // app modules

async function loadAppModules() {
  const [db, Patient, CollabCase, CollabSettlement, Transactions, Payable, Receivable, Employee, derivation, formula, cache] = await Promise.all([
    import("@/lib/db"),
    import("@/models/Patient"),
    import("@/models/CollabCase"),
    import("@/models/CollabSettlement"),
    import("@/models/Transactions"),
    import("@/models/Payable"),
    import("@/models/Receivable"),
    import("@/models/Employee"),
    import("@/lib/collabDerivation"),
    import("@/lib/collabFormula"),
    import("@/lib/cache"),
  ]);
  const [DeleteLog, reversal] = await Promise.all([import("@/models/DeleteLog"), import("@/lib/reverseTransaction")]);
  return {
    dbConnect: db.default,
    Patient: Patient.default,
    CollabCase: CollabCase.default,
    CollabSettlement: CollabSettlement.default,
    Transactions: Transactions.default,
    Payable: Payable.default,
    Receivable: Receivable.default,
    Employee: Employee.default,
    createCollabCaseAtomic: derivation.createCollabCaseAtomic,
    recordCollabCollectionAtomic: derivation.recordCollabCollectionAtomic,
    computeCaseBalance: derivation.computeCaseBalance,
    isFullyCollected: derivation.isFullyCollected,
    crystalliseClinicShare: derivation.crystalliseClinicShare,
    unwindClinicShareCrystallisation: derivation.unwindClinicShareCrystallisation,
    isCaseSettleable: formula.isCaseSettleable,
    cacheInvalidate: cache.cacheInvalidate,
    DeleteLog: DeleteLog.default,
    reverseTransaction: reversal.reverseTransaction,
  };
}

async function main() {
  if (!process.env.MONGODB_URI) {
    console.error("MONGODB_URI set nahi. Aise chalao:\n  node --env-file=.env scripts/settle-collab-sheet.mjs");
    process.exit(1);
  }
  if (COMMIT && opt("confirm") !== CONFIRM_PHRASE) {
    console.error(`--commit ke saath --confirm=${CONFIRM_PHRASE} bhi do.`);
    process.exit(1);
  }
  if (!VALID_PROCEDURES.includes(CONFIG.procedure)) {
    console.error(`--procedure "${CONFIG.procedure}" valid nahi. Inme se: ${VALID_PROCEDURES.join(", ")}`);
    process.exit(1);
  }
  if (!SETTLEMENT_MODES.includes(CONFIG.settlement.mode)) {
    console.error(`--settle-mode "${CONFIG.settlement.mode}" valid nahi. Inme se: ${SETTLEMENT_MODES.join(", ")}`);
    process.exit(1);
  }
  if (flag("no-sheets-webhook")) delete process.env.SHEETS_WEBHOOK_URL;

  // ---- 1. Sheet → plans ----
  const { plans: allPlans, orphans, rowsCount, shareDefaults } = planSheet();
  const plans = ONLY_PHONE ? allPlans.filter((p) => p.phone === ONLY_PHONE) : allPlans;

  console.log(`\n${COMMIT ? "COMMIT" : "DRY RUN"} — collab sheet (${CONFIG.tag})`);
  console.log(`Rows: ${rowsCount} · Patients (unique phone): ${allPlans.length} · Converted: ${allPlans.filter((p) => p.converted).length}`);
  console.log(`Clinic share defaults: ${Object.entries(shareDefaults).map(([c, s]) => `${c} ${rupee(s)}`).join(", ")}`);
  if (!CONFIG.usAccounts.upi.furtherMode) console.log("⚠  --upi-account nahi diya — Ryan ki UPI collection wale patients REVIEW mein jayenge");
  if (!CONFIG.settlement.furtherMode) console.log("⚠  --settle-account nahi diya — PAID IN / PAID OUT settlements skip honge");

  // ---- 2. DB ----
  M = await loadAppModules();
  const conn = await M.dbConnect();
  const dbName = conn.connection.db.databaseName;
  console.log(`Database: ${dbName}`);
  if (COMMIT && CONFIG.expectedDb && dbName !== CONFIG.expectedDb) {
    console.error(`DB "${dbName}" hai, expected "${CONFIG.expectedDb}". Sahi hai toh --expect-db=${dbName} do.`);
    process.exit(1);
  }

  const employees = await M.Employee.find({}).select("name isactive").lean();
  const ctx = { employees };

  const results = [];
  for (const plan of plans) {
    let res;
    try {
      res = await processPlan(plan, ctx);
    } catch (err) {
      res = baseResult(plan);
      res.status = "ERROR";
      res.errors.push(err?.message || String(err));
    }
    results.push(res);
    printResult(res);
  }
  if (!ONLY_PHONE) {
    const touched = new Set(results.map((r) => r.caseId).filter(Boolean));
    for (const r of results) for (const id of r.touchedCaseIds || []) touched.add(id);
    console.log(`\n---------- November se pehle ke collab cases (--pre-nov=${CONFIG.preMonth}) ----------`);
    const pre = await settlePreMonthCases(touched);
    for (const r of pre) {
      results.push(r);
      printResult(r);
    }
    for (const o of orphans) {
      results.push({ phone: o.phoneRaw, name: o.name, rows: [o.rowNo], clinic: o.clinic || o.location, status: "REVIEW", actions: [], review: o.issues, notes: [], errors: [], skippedRows: [] });
    }
  }

  // ---- 3. Summary + report ----
  const count = (s) => results.filter((r) => r.status === s).length;
  console.log("\n================ SUMMARY ================");
  for (const s of ["DONE", "WOULD_APPLY", "PARTIAL", "NO_CHANGE", "REVIEW", "ERROR"]) if (count(s)) console.log(`  ${s.padEnd(12)} ${count(s)}`);
  const skipped = results.flatMap((r) => r.skippedRows || []);
  if (skipped.length) console.log(`  Rows skip (shared phone): ${skipped.length}`);

  const reviewList = results.filter((r) => ["REVIEW", "PARTIAL", "ERROR"].includes(r.status));
  if (reviewList.length) {
    console.log("\nHAATH SE DEKHNA HAI:");
    for (const r of reviewList) {
      console.log(`  [${r.status}] R${r.rows.join(",R")} ${r.name} (${r.phone}, ${r.clinic || "?"})`);
      for (const x of [...r.review, ...r.errors]) console.log(`      - ${x}`);
    }
  }

  const dir = path.join(ROOT_DIR, "scripts", "reports");
  fs.mkdirSync(dir, { recursive: true });
  const stamp = `${CONFIG.tag}-${COMMIT ? "commit" : "dryrun"}-${Date.now()}`;
  const jsonFile = path.join(dir, `settle-collab-sheet-${stamp}.json`);
  const csvFile = path.join(dir, `settle-collab-sheet-${stamp}.csv`);
  fs.writeFileSync(jsonFile, JSON.stringify({ commit: COMMIT, config: { ...CONFIG, branchMap: undefined }, results }, null, 2));
  const header = ["Rows", "Phone", "Name", "Clinic", "Status", "Actions", "Review", "Notes", "Errors"];
  const lines = results.map((r) =>
    [r.rows.join(" "), r.phone, r.name, r.clinic, r.status, r.actions.join(" | "), r.review.join(" | "), r.notes.join(" | "), r.errors.join(" | ")].map(csvCell).join(","),
  );
  fs.writeFileSync(csvFile, [header.map(csvCell).join(","), ...lines].join("\n"));
  console.log(`\nReport: ${path.relative(ROOT_DIR, jsonFile)}\n        ${path.relative(ROOT_DIR, csvFile)}`);

  if (COMMIT && results.some((r) => r.status === "DONE" || r.status === "PARTIAL")) {
    try {
      await M.cacheInvalidate("finance", "owner", "patients");
    } catch {
      // cache na ho toh koi baat nahi
    }
  }
  if (!COMMIT) console.log(`\nDRY RUN — kuch nahi likha. Likhne ke liye --commit --confirm=${CONFIRM_PHRASE} do.\n`);
}

// ============================ PER PATIENT =================================

function baseResult(plan) {
  return {
    phone: plan.phone,
    name: plan.name,
    rows: plan.rowNos,
    clinic: plan.clinic,
    status: "NO_CHANGE",
    patientId: null,
    caseId: null,
    actions: [],
    review: [...plan.review],
    notes: [...plan.notes],
    errors: [],
    skippedRows: plan.skippedRows,
  };
}

function findEmployee(ctx, name) {
  if (!name) return null;
  const key = name.toLowerCase().replace(/\s+/g, " ").trim();
  const hits = ctx.employees.filter((e) => (e.name || "").toLowerCase().replace(/\s+/g, " ").trim() === key);
  const active = hits.filter((e) => e.isactive !== false);
  const pool = active.length ? active : hits;
  return pool.length === 1 ? pool[0] : null;
}

async function sumAmount(Model, match) {
  const [agg] = await Model.aggregate([{ $match: match }, { $group: { _id: null, total: { $sum: "$amount" } } }]);
  return round2(agg?.total || 0);
}

async function processPlan(plan, ctx) {
  const res = baseResult(plan);
  const { Patient } = M;

  const patientBlocked = !plan.clinic || !plan.name || plan.review.some((r) => r.startsWith("Ek hi number") || r.startsWith("Ek patient ki alag clinics"));
  let financeBlocked = plan.review.length > 0;
  const blockFinance = (msg) => {
    res.review.push(msg);
    financeBlocked = true;
  };

  // ---------------- A. Patient dhundho ----------------
  const phone = plan.phone;
  const matches = await Patient.find({
    $or: [
      { "personal.phoneNormalized": phone },
      { "personal.phone": { $in: [phone, `+91${phone}`, `91${phone}`, `0${phone}`, `+91 ${phone}`] } },
    ],
  });
  if (matches.length > 1) {
    res.review.push(`CRM mein is number ke ${matches.length} patients (${matches.map((p) => p.personal?.name).join(", ")})`);
    res.status = "REVIEW";
    return res;
  }
  let patient = matches[0] || null;
  if (patient) res.patientId = String(patient._id);
  if (patientBlocked) {
    res.status = "REVIEW";
    return res;
  }

  const employee = findEmployee(ctx, plan.refName);
  if (plan.refName && !employee) res.notes.push(`Ref "${plan.refName}" ka unique employee nahi mila — remarks mein likha`);

  const remarkLine =
    `[${CONFIG.tag}] Collab sheet R${plan.rowNos.join(",R")}` +
    (plan.refName ? ` · Ref: ${plan.refName}` : "") +
    (plan.team ? ` · Team: ${plan.team}` : "") +
    (plan.remark ? ` · Note: ${plan.remark.slice(0, 300)}` : "");

  // ---------------- B. Patient — SHEET WINS ----------------
  const patientOps = [];
  let createPatient = false;

  if (!patient) {
    if (plan.converted && !plan.pkgReliable) {
      res.review.push("CRM mein patient nahi mila, sheet mein package bhi nahi (PENDING CLEAR) — purana patient dusre number pe hoga");
      res.status = "REVIEW";
      return res;
    }
    createPatient = true;
    res.actions.push(`Patient banega: ${plan.name}, ${plan.clinic}, visit ${fmtDate(plan.visitDate)}${plan.converted ? `, package ${rupee(plan.pkg)}` : " (consult, not converted)"}${employee ? `, ref ${employee.name}` : ""}`);
  } else {
    const p = patient.personal || {};
    if (!sameName(p.name || "", plan.name)) res.notes.push(`Naam alag: CRM "${p.name}" vs sheet "${plan.name}" (naam nahi badla — same number pe dusra insaan ho sakta hai)`);
    if (p.branch !== plan.clinic) patientOps.push({ label: `branch ${p.branch || "—"} → ${plan.clinic}`, apply: (d) => { d.personal.branch = plan.clinic; } });
    if (plan.visitDate && (!p.visitDate || (new Date(p.visitDate) >= MONTH_START && fmtDate(p.visitDate) !== fmtDate(plan.visitDate)))) {
      patientOps.push({ label: `visit date ${fmtDate(p.visitDate)} → ${fmtDate(plan.visitDate)}`, apply: (d) => { d.personal.visitDate = plan.visitDate; } });
    }
    if (plan.purpose && p.purpose !== plan.purpose) patientOps.push({ label: `purpose → ${plan.purpose}`, apply: (d) => { d.personal.purpose = plan.purpose; } });
    if (employee && String(p.reference || "") !== String(employee._id)) patientOps.push({ label: `reference → ${employee.name}`, apply: (d) => { d.personal.reference = employee._id; } });
    if (plan.pkgReliable && p.packageQuoted !== plan.pkg) patientOps.push({ label: `package quoted → ${rupee(plan.pkg)}`, apply: (d) => { d.personal.packageQuoted = plan.pkg; } });
    if (!(p.remarks || "").includes(`[${CONFIG.tag}]`)) {
      patientOps.push({ label: null, apply: (d) => { d.personal.remarks = [d.personal.remarks, remarkLine].filter(Boolean).join("\n"); } });
    }
  }

  const surgeryOp =
    CONFIG.setSurgeryDate && plan.surgeryDoneDate && !patient?.surgery?.surgeryDate
      ? {
          label: `surgery DONE → surgeryDate ${fmtDate(plan.surgeryDoneDate)}`,
          apply: (d) => {
            d.surgery = d.surgery || {};
            d.surgery.surgeryDate = plan.surgeryDoneDate;
            if (!d.surgery.location) d.surgery.location = plan.clinic;
          },
        }
      : null;

  // ---------------- C. Finance ----------------
  const fin = {
    mode: null, // "create" | "settle-only" | "rebuild"
    keepCase: null,
    cancelCases: [], // [{ case, settlements }]
    deleteSettlements: [],
    reverseTxIds: [],
    revise: null, // { packageAmount, clinicShare, clinic }
    setPatientPackage: null,
    newCollections: [],
    extraDiscount: 0,
    settlements: [],
    pkgT: null,
    shareT: null,
  };
  if (plan.converted && !financeBlocked) {
    await planFinance({ plan, patient, res, fin, blockFinance });
  }

  // ---------------- D. Actions (print) ----------------
  if (!createPatient && patient) {
    const labels = patientOps.map((o) => o.label).filter(Boolean);
    if (fin.setPatientPackage && !financeBlocked) labels.push(`package ${rupee(patient.payments?.totalAmount || 0)} → ${rupee(fin.setPatientPackage)}`);
    if (labels.length) res.actions.push(`Patient update: ${labels.join(", ")}`);
  }
  if (surgeryOp && !(plan.converted && financeBlocked)) res.actions.push(surgeryOp.label);
  if (plan.converted && !financeBlocked) {
    for (const x of fin.cancelCases) {
      res.actions.push(`Duplicate case #${String(x.case._id).slice(-6)} CANCEL (entries reverse${x.settlements.length ? `, ${x.settlements.length} settlement delete` : ""})`);
    }
    if (fin.mode === "create") {
      res.actions.push(`Collab case banega: ${plan.clinic}, ${plan.procedure}, package ${rupee(fin.pkgT)}, clinic share ${rupee(fin.shareT)}${plan.clinicShareSource === "inferred" ? " (inferred)" : ""}`);
    }
    if (fin.mode === "rebuild") {
      const r = fin.revise;
      const bits = [];
      if (r.packageAmount !== undefined) bits.push(`package ${rupee(fin.keepCase.packageAmount)} → ${rupee(r.packageAmount)}`);
      if (r.clinicShare !== undefined) bits.push(`share ${rupee(fin.keepCase.clinicShare)} → ${rupee(r.clinicShare)}`);
      if (r.clinic !== undefined) bits.push(`clinic ${fin.keepCase.clinic} → ${r.clinic}`);
      res.actions.push(
        `Case #${String(fin.keepCase._id).slice(-6)} SHEET KE HISAAB SE REBUILD: ${fin.reverseTxIds.length} entry reverse` +
          (fin.deleteSettlements.length ? `, ${fin.deleteSettlements.length} purana settlement delete` : "") +
          (bits.length ? `, ${bits.join(", ")}` : ""),
      );
    }
    fin.newCollections.forEach((c, i) => {
      const isLast = i === fin.newCollections.length - 1;
      res.actions.push(
        `Collection ${c.carry ? "(purani CRM entry, sahi discount)" : `R${c.rowNo}${c.prior ? " (pichhli booking)" : ""}`} ${fmtDate(c.date)}: ${rupee(c.amount)} by ${c.collectedBy} (${c.collectedBy === "US" ? c.method : c.mode})` +
          (isLast && fin.extraDiscount ? ` + discount/loan charges ${rupee(fin.extraDiscount)}` : ""),
      );
    });
    for (const s of fin.settlements) res.actions.push(`Settlement ${s.carry ? "(CRM wala wapas)" : `R${s.rowNo}`} ${s.direction} ${rupee(s.amount)} ${fmtDate(s.date)}`);
  }

  const financeWork =
    plan.converted &&
    !financeBlocked &&
    (fin.mode === "create" || fin.mode === "rebuild" || fin.cancelCases.length || fin.setPatientPackage || fin.newCollections.length || fin.settlements.length);
  const hasWork = createPatient || patientOps.some((o) => o.label) || (surgeryOp && !(plan.converted && financeBlocked)) || financeWork;

  if (fin.keepCase) res.caseId = String(fin.keepCase._id);
  res.touchedCaseIds = [fin.keepCase, ...fin.cancelCases.map((x) => x.case)].filter(Boolean).map((c) => String(c._id));
  if (!COMMIT) {
    res.status = financeBlocked && plan.converted ? "REVIEW" : hasWork ? "WOULD_APPLY" : "NO_CHANGE";
    if (res.status !== "REVIEW" && res.review.length) res.status = "PARTIAL";
    return res;
  }

  // ---------------- E. COMMIT ----------------
  const actor = CONFIG.actor;
  const done = [];
  try {
    // E1. Patient
    if (createPatient) {
      const doc = new Patient({
        personal: {
          name: plan.name,
          phone,
          branch: plan.clinic,
          visitDate: plan.visitDate,
          reference: employee?._id || null,
          purpose: plan.purpose,
          packageQuoted: plan.pkg || undefined,
          remarks: remarkLine,
        },
        counselling: plan.converted ? { finlpackage: plan.pkg } : {},
        payments: plan.converted ? { totalAmount: plan.pkg, amountReceived: 0, pendingAmount: plan.pkg, discount: 0 } : {},
        createdBy: { ...actor, date: new Date() },
      });
      if (surgeryOp && !financeBlocked) surgeryOp.apply(doc);
      if (!plan.converted) {
        doc.ops = { status: "NOT_CONVERTED" };
        doc.$locals.preserveImportedStatus = true;
      }
      patient = await doc.save();
      res.patientId = String(patient._id);
      done.push("patient created");
      if (employee) await M.Employee.updateOne({ _id: employee._id }, { $addToSet: { patient: patient._id } });
    } else {
      const ops = [...patientOps];
      if (fin.setPatientPackage && !financeBlocked) {
        ops.push({
          label: "package",
          apply: (d) => {
            d.counselling = d.counselling || {};
            d.counselling.finlpackage = fin.setPatientPackage;
            d.payments = d.payments || {};
            d.payments.totalAmount = fin.setPatientPackage;
          },
        });
      }
      if (surgeryOp && !(plan.converted && financeBlocked)) ops.push(surgeryOp);
      if (ops.some((o) => o.label)) {
        for (const o of ops) o.apply(patient);
        patient.editors = patient.editors || [];
        patient.editors.push({ ...actor, date: new Date() });
        await patient.save();
        done.push("patient updated");
        if (employee && ops.some((o) => o.label?.startsWith("reference"))) {
          await M.Employee.updateOne({ _id: employee._id }, { $addToSet: { patient: patient._id } });
        }
      }
    }

    if (plan.converted && !financeBlocked) {
      // E2. Duplicates cancel + rebuild teardown (ek DB transaction)
      if (fin.cancelCases.length || fin.mode === "rebuild") {
        await teardown({ fin, actor });
        done.push(fin.mode === "rebuild" ? "case teardown (sheet rebuild)" : "duplicates cancelled");
      }

      // E3. Naya case
      let caseId = fin.keepCase?._id;
      if (fin.mode === "create") {
        const created = await M.createCollabCaseAtomic({
          patientId: patient._id,
          patientName: plan.name,
          clinic: plan.clinic,
          procedure: plan.procedure,
          totalPackage: fin.pkgT,
          discount: 0,
          ourShare: round2(fin.pkgT - fin.shareT),
          clinicShare: fin.shareT,
          ourReceived: 0,
          clinicReceived: 0,
          date: plan.collections[0]?.date || plan.visitDate,
          remarks: remarkLine,
          actor,
        });
        caseId = created.collabCase._id;
        res.caseId = String(caseId);
        done.push("case created");
      }

      // E4. Collections (CRM engine — receivable / crystallisation / payable khud)
      for (let i = 0; i < fin.newCollections.length; i++) {
        const c = fin.newCollections[i];
        const isLast = i === fin.newCollections.length - 1;
        const acct = c.collectedBy === "US" ? (c.carry ? { receiptMode: c.receiptMode, furtherMode: c.furtherMode } : CONFIG.usAccounts[c.method]) : null;
        await M.recordCollabCollectionAtomic({
          caseId,
          amount: c.amount,
          discount: isLast ? fin.extraDiscount : 0,
          date: c.date,
          collectedBy: c.collectedBy,
          method: c.collectedBy === "US" ? c.method : undefined,
          mode: c.collectedBy === "CLINIC" ? c.mode : undefined,
          reference: c.marker,
          receiptMode: acct?.receiptMode || "",
          furtherMode: acct?.furtherMode || "",
          note: `Collab sheet R${c.rowNo} (${c.label})${isLast && fin.extraDiscount ? ` · discount/loan charges ${rupee(fin.extraDiscount)}` : ""}`,
          actor,
        });
        done.push(`collection R${c.rowNo}${c.prior ? "-prior" : ""}`);
      }

      // E5. Settlements
      if (fin.settlements.length) {
        const collabCase = await M.CollabCase.findById(caseId);
        for (const s of fin.settlements) {
          await createSettlement({ collabCase, settlement: s, actor, remarks: `Collab settlement — ${collabCase.clinic} · ${s.carry ? `${CONFIG.tag} rebuild (purana CRM settlement wapas)` : `${CONFIG.tag} R${s.rowNo}`}` });
          done.push(`settlement R${s.rowNo} ${s.direction}`);
        }
      }
    }

    res.status = res.review.length ? "PARTIAL" : done.length ? "DONE" : "NO_CHANGE";
    if (financeBlocked && plan.converted) res.status = "REVIEW";
  } catch (err) {
    res.errors.push(`${err?.message || err} (ho chuka: ${done.join(", ") || "kuch nahi"} — dobara chalane pe yahin se aage)`);
    res.status = done.length ? "PARTIAL" : "ERROR";
  }
  return res;
}

// ---------------------------------------------------------------------------
// Case ki CRM state — live entries (reverse hui nahi), net amount (partial
// reversal minus), US/CLINIC, crystallisation rows, settlements.
// ---------------------------------------------------------------------------
async function loadCaseState(collabCase) {
  const { Transactions, CollabSettlement } = M;
  const all = await Transactions.find({ "collabRef.caseId": collabCase._id })
    .select("amount discount method paymentId date receivableId payableId reversalOf isReversed collabRef costType furtherMode receiptMode externalParty")
    .lean();
  const reversedBy = new Map();
  for (const t of all) {
    if (t.reversalOf) reversedBy.set(String(t.reversalOf), (reversedBy.get(String(t.reversalOf)) || 0) + Math.abs(t.amount || 0));
  }
  const live = all
    .filter((t) => !t.reversalOf && !t.isReversed)
    .map((t) => ({ ...t, net: round2((t.amount || 0) - (reversedBy.get(String(t._id)) || 0)) }))
    .filter((t) => t.net > 0.005 || (t.discount || 0) > 0);

  const cryst = live.filter((t) => t.collabRef?.crystallisation === true);
  const coll = live
    .filter((t) => t.costType === "Revenue" && !t.receivableId && !t.collabRef?.crystallisation && !t.collabRef?.settlementId)
    .map((t) => ({
      _id: t._id,
      amount: t.net,
      discount: t.discount || 0,
      collector: t.method === "paid_to_external" ? "CLINIC" : "US",
      method: t.method,
      paymentId: t.paymentId || "",
      date: t.date,
      furtherMode: t.furtherMode || "",
      receiptMode: t.receiptMode || "",
      externalParty: t.externalParty || null,
    }));
  const settlements = await CollabSettlement.find({ "coveredCases.case": collabCase._id }).lean();
  return {
    cryst,
    coll,
    collected: round2(coll.reduce((s, t) => s + t.amount, 0)),
    discount: round2(coll.reduce((s, t) => s + t.discount, 0)),
    settlements,
  };
}

async function openBalances(collabCase) {
  const { Payable, Receivable, Transactions } = M;
  let payableOpen = 0;
  let receivableOpen = 0;
  if (collabCase.clinicSharePayable) {
    const pay = await Payable.findById(collabCase.clinicSharePayable).select("totalAmount isCancelled").lean();
    if (pay && !pay.isCancelled) payableOpen = round2(pay.totalAmount - (await sumAmount(Transactions, { payableId: pay._id, approvalStatus: "APPROVED" })));
  }
  if (collabCase.clinicShareReceivable) {
    const rec = await Receivable.findById(collabCase.clinicShareReceivable).select("totalAmount isCancelled").lean();
    if (rec && !rec.isCancelled) receivableOpen = round2(rec.totalAmount - (await sumAmount(Transactions, { receivableId: rec._id, approvalStatus: "APPROVED" })));
  }
  return { payableOpen, receivableOpen };
}

function allocationFor(settlement, caseId) {
  const line = (settlement.coveredCases || []).find((c) => String(c.case) === String(caseId));
  return line ? round2(line.amount) : 0;
}

// Ek list ko dusri se greedy match: (1) marker (2) amount + collector
function matchCollections(sheetList, crmList) {
  const used = new Set();
  const unmatchedSheet = [];
  for (const c of sheetList) {
    const hit =
      crmList.find((t) => !used.has(String(t._id)) && t.paymentId === c.marker) ||
      crmList.find((t) => !used.has(String(t._id)) && Math.abs(t.amount - c.amount) <= EPS && t.collector === c.collectedBy);
    if (hit) used.add(String(hit._id));
    else unmatchedSheet.push(c);
  }
  const unmatchedCrm = crmList.filter((t) => !used.has(String(t._id)));
  return { unmatchedSheet, unmatchedCrm };
}

async function planFinance({ plan, patient, res, fin, blockFinance }) {
  const { CollabCase } = M;
  const S_of = (list) => round2(list.reduce((s, c) => s + c.amount, 0));
  const clinicOf = (list) => round2(list.filter((c) => (c.collectedBy || c.collector) === "CLINIC").reduce((s, c) => s + c.amount, 0));

  const cases = patient ? await CollabCase.find({ patient: patient._id, status: { $ne: "CANCELLED" } }).sort({ createdAt: 1 }) : [];
  const overrides = plan.collections.filter((c) => c.prior);
  const sheetMonth = plan.collections.filter((c) => !c.prior);

  // ---------- Naya case ----------
  if (!cases.length) {
    fin.mode = "create";
    fin.pkgT = plan.pkg;
    fin.shareT = plan.clinicShare;
    if (!fin.pkgT) return blockFinance("Na CRM mein case, na sheet mein package — case nahi ban sakta");
    if (!fin.shareT) return blockFinance("Clinic share nahi pata");
    const net = round2(S_of(plan.collections) + (plan.lastPending || 0));
    if (plan.shareTotal && plan.shareTotal - net > EPS) {
      return blockFinance(
        `Shares total ${rupee(plan.shareTotal)}, par sheet collections + pending = ${rupee(net)} — ${rupee(plan.shareTotal - net)} pehle (pichhle mahine) collect hua hoga aur CRM mein case nahi. PRIOR_COLLECTIONS[${plan.rowNos[0]}] mein daalo`,
      );
    }
    if (plan.shareTotal && net - plan.shareTotal > EPS) res.notes.push(`Shares total ${rupee(plan.shareTotal)} < collections + pending ${rupee(net)} — collections + pending follow kiya`);
    const discountT = round2(fin.pkgT - net);
    if (discountT < -EPS) return blockFinance(`Collections + pending ${rupee(net)} package ${rupee(fin.pkgT)} se zyada`);
    fin.extraDiscount = discountT > EPS ? discountT : 0;
    fin.newCollections = [...plan.collections];
    if (fin.extraDiscount && !fin.newCollections.length) return blockFinance(`Discount ${rupee(fin.extraDiscount)} lagana hai par koi collection nahi`);
    if (patient) {
      const cur = patient.payments?.totalAmount || patient.counselling?.finlpackage || 0;
      if (Math.abs(cur - fin.pkgT) > EPS) fin.setPatientPackage = fin.pkgT;
    }
    const C = clinicOf(fin.newCollections);
    const collected = S_of(fin.newCollections);
    const fully = M.isCaseSettleable({ packageAmount: fin.pkgT, collected, discount: fin.extraDiscount });
    checkAccounts(fin, blockFinance);
    planSheetSettlements({ plan, res, fin, payableOpen: fully ? Math.max(0, fin.shareT - C) : 0, receivableOpen: round2(C - (fully ? Math.min(C, fin.shareT) : 0)), crmSettlements: [], caseId: null, willDelete: true });
    if (fully) res.notes.push(C >= fin.shareT ? `Case poora → clinic se lena ${rupee(C - fin.shareT)}` : `Case poora → clinic ko dena ${rupee(fin.shareT - C)}`);
    return;
  }

  // ---------- Existing case(s) ----------
  const states = [];
  for (const c of cases) states.push({ case: c, state: await loadCaseState(c) });
  states.sort(
    (a, b) =>
      b.state.collected - a.state.collected ||
      Number(!!b.case.clinicShareSettledAt) - Number(!!a.case.clinicShareSettledAt) ||
      new Date(b.case.createdAt) - new Date(a.case.createdAt),
  );
  const keep = states[0];
  fin.keepCase = keep.case;
  for (const x of states.slice(1)) {
    const multi = x.state.settlements.filter((s) => (s.coveredCases || []).length > 1);
    if (multi.length) return blockFinance(`Duplicate case #${String(x.case._id).slice(-6)} pe multi-case settlement hai — CRM mein haath se hatao`);
    fin.cancelCases.push({ case: x.case, settlements: x.state.settlements });
    res.notes.push(`Duplicate case #${String(x.case._id).slice(-6)} (collected ${rupee(x.state.collected)}) cancel hoga, #${String(keep.case._id).slice(-6)} rakha`);
  }

  const kc = keep.case;
  const st = keep.state;
  const priorTx = st.coll.filter((t) => new Date(t.date) < MONTH_START);
  const monthTx = st.coll.filter((t) => new Date(t.date) >= MONTH_START);

  // Sheet ki pichhli booking (PRIOR_COLLECTIONS) vs CRM ki purani entries
  let priorKeep = [...priorTx];
  const overridesToAdd = [];
  const priorToReverse = [];
  for (const o of overrides) {
    const same = priorKeep.find((t) => Math.abs(t.amount - o.amount) <= EPS && t.collector === o.collectedBy);
    if (same) {
      priorKeep = priorKeep.filter((t) => t !== same);
      priorKeep.push({ ...same, satisfiedOverride: true });
      res.notes.push(`R${o.rowNo} pichhli booking ${rupee(o.amount)} CRM mein sahi hai`);
      continue;
    }
    const sameAmt = priorKeep.find((t) => Math.abs(t.amount - o.amount) <= EPS);
    if (sameAmt) {
      priorKeep = priorKeep.filter((t) => t !== sameAmt);
      priorToReverse.push(sameAmt);
      res.notes.push(`R${o.rowNo} pichhli booking ${rupee(o.amount)} CRM mein ${sameAmt.collector} ke naam — sheet ke hisaab se ${o.collectedBy} karenge`);
    }
    overridesToAdd.push(o);
  }

  const pkgT = plan.pkgReliable ? plan.pkg : kc.packageAmount;
  let shareT = kc.clinicShare;
  if (plan.clinicShareSource === "sheet") shareT = plan.clinicShare;
  else if (!kc.clinicShare && plan.clinicShare) shareT = plan.clinicShare; // CRM 0 → clinic default
  fin.pkgT = pkgT;
  fin.shareT = shareT;
  if (!shareT) return blockFinance("Clinic share na sheet mein, na CRM mein");

  // Sheet ke rows ↔ CRM ki November entries
  const mm = matchCollections(sheetMonth, monthTx);
  const reAdd = []; // purani CRM entries jo reverse karke sahi discount ke saath dobara banengi
  const toColl = (t, label) => ({
    rowNo: "CRM",
    date: t.date,
    amount: t.amount,
    collectedBy: t.collector,
    method: t.collector === "US" ? t.method : null,
    mode: t.collector === "CLINIC" ? (CLINIC_MODES.includes(t.externalParty?.method) ? t.externalParty.method : "other") : null,
    receiptMode: t.collector === "US" ? t.receiptMode || "" : "",
    furtherMode: t.collector === "US" ? t.furtherMode || "" : "",
    label,
    marker: `CARRY-${t._id}`,
    prior: true,
    carry: true,
  });
  const sortColl = (list) => list.sort((x, y) => (x.date ? new Date(x.date).getTime() : 0) - (y.date ? new Date(y.date).getTime() : 0) || String(x.rowNo).localeCompare(String(y.rowNo)));
  const calc = () => {
    const newAll = sortColl([...reAdd, ...overridesToAdd, ...sheetMonth]);
    const priorTotal = S_of(priorKeep);
    return { newAll, priorTotal, net: round2(priorTotal + S_of(newAll) + (plan.lastPending || 0)) };
  };

  // Galat date / double entry: sheet ki row jaisi (amount + collector) entry CRM mein
  // November se pehle ki date pe hai aur total zyada aa raha hai → woh wahi payment hai.
  {
    const limit = plan.shareTotal || pkgT;
    let { net } = calc();
    for (const r of sheetMonth) {
      if (net - limit <= EPS) break;
      const p = priorKeep.find((t) => !t.satisfiedOverride && Math.abs(t.amount - r.amount) <= EPS && t.collector === r.collectedBy && t.amount <= net - limit + EPS);
      if (!p) continue;
      priorKeep = priorKeep.filter((t) => t !== p);
      priorToReverse.push(p);
      res.notes.push(
        mm.unmatchedSheet.includes(r)
          ? `R${r.rowNo} ${rupee(r.amount)} CRM mein ${fmtDate(p.date)} ki date pe hai — reverse karke sheet ki date (${fmtDate(r.date)}) pe`
          : `R${r.rowNo} ${rupee(r.amount)} CRM mein DO BAAR hai (${fmtDate(p.date)} wali extra) — extra reverse`,
      );
      net = calc().net;
    }
  }

  let { newAll, priorTotal, net } = calc();
  if (plan.shareTotal && plan.shareTotal - net > EPS) {
    return blockFinance(
      `Shares total ${rupee(plan.shareTotal)}, par CRM ki purani entries ${rupee(priorTotal)} + sheet ${rupee(S_of(newAll))} + pending ${rupee(plan.lastPending)} = ${rupee(net)} — ` +
        `${rupee(plan.shareTotal - net)} ka hisaab nahi. Pichhli booking thi toh PRIOR_COLLECTIONS[${plan.rowNos[0]}] mein daalo`,
    );
  }
  if (plan.shareTotal && net - plan.shareTotal > EPS) res.notes.push(`Shares total ${rupee(plan.shareTotal)} < asli collections + pending ${rupee(net)} — collections follow kiya`);

  const discountT = round2(pkgT - net);
  if (discountT < -EPS) return blockFinance(`Collections + pending ${rupee(net)} package ${rupee(pkgT)} se zyada`);
  let priorDiscount = round2(priorKeep.reduce((x, t) => x + t.discount, 0));
  let extra = round2(discountT - priorDiscount);
  if (extra < -EPS) {
    // Purani (pichhle mahine ki) entries pe discount zyada → reverse + same amount/date/account, sahi discount
    const withDisc = priorKeep.filter((t) => t.discount > 0);
    for (const t of withDisc) {
      priorToReverse.push(t);
      reAdd.push(toColl(t, "purani CRM entry — discount sheet ke hisaab se"));
    }
    priorKeep = priorKeep.filter((t) => !(t.discount > 0));
    res.notes.push(`Purani entry ka discount ${rupee(priorDiscount)} → sheet ke hisaab se total ${rupee(discountT)} (entry reverse + dobara)`);
    ({ newAll, priorTotal, net } = calc());
    priorDiscount = round2(priorKeep.reduce((x, t) => x + t.discount, 0));
    extra = round2(discountT - priorDiscount);
  }

  // CRM pehle se sheet jaisa hai?
  const { unmatchedSheet, unmatchedCrm } = mm;
  const diffs = [];
  if (unmatchedSheet.length) diffs.push(`sheet ki ${unmatchedSheet.map((c) => `R${c.rowNo} ${rupee(c.amount)} ${c.collectedBy}`).join(", ")} CRM mein nahi`);
  if (unmatchedCrm.length) diffs.push(`CRM ki ${unmatchedCrm.map((t) => `${rupee(t.amount)} ${t.collector} ${fmtDate(t.date)}`).join(", ")} sheet mein nahi`);
  if (overridesToAdd.length) diffs.push(`pichhli booking ${overridesToAdd.map((o) => rupee(o.amount)).join(", ")} CRM mein nahi/galat`);
  if (priorToReverse.length) diffs.push(`${priorToReverse.length} purani entry galat/double`);
  if (Math.abs(kc.packageAmount - pkgT) > EPS) diffs.push(`package ${rupee(kc.packageAmount)} ≠ ${rupee(pkgT)}`);
  if (Math.abs(kc.clinicShare - shareT) > EPS) diffs.push(`share ${rupee(kc.clinicShare)} ≠ ${rupee(shareT)}`);
  if (Math.abs(st.discount - discountT) > EPS) diffs.push(`discount ${rupee(st.discount)} ≠ ${rupee(discountT)}`);
  if (kc.clinic !== plan.clinic) diffs.push(`clinic ${kc.clinic} ≠ ${plan.clinic}`);

  const cur = patient.payments?.totalAmount || patient.counselling?.finlpackage || 0;
  if (Math.abs(cur - pkgT) > EPS) fin.setPatientPackage = pkgT;

  if (!diffs.length && !fin.cancelCases.length) {
    fin.mode = "settle-only";
    const { payableOpen, receivableOpen } = await openBalances(kc);
    planSheetSettlements({ plan, res, fin, payableOpen, receivableOpen, crmSettlements: st.settlements, caseId: kc._id, willDelete: false });
    return;
  }

  // ---------- REBUILD ----------
  fin.mode = diffs.length ? "rebuild" : "settle-only";
  if (fin.mode === "settle-only") {
    const { payableOpen, receivableOpen } = await openBalances(kc);
    planSheetSettlements({ plan, res, fin, payableOpen, receivableOpen, crmSettlements: st.settlements, caseId: kc._id, willDelete: false });
    return;
  }
  res.notes.push(`CRM vs sheet farak: ${diffs.join(" · ")}`);
  const multi = st.settlements.filter((s) => (s.coveredCases || []).length > 1);
  if (multi.length) return blockFinance(`Case pe ${multi.length} multi-case settlement hai (kai patients ek saath) — script use delete nahi karega, CRM mein haath se hatao`);

  fin.deleteSettlements = st.settlements;
  fin.reverseTxIds = [...monthTx, ...priorToReverse].map((t) => t._id).concat(st.cryst.map((t) => t._id));
  fin.revise = {};
  if (Math.abs(kc.packageAmount - pkgT) > EPS) fin.revise.packageAmount = pkgT;
  if (Math.abs(kc.clinicShare - shareT) > EPS) fin.revise.clinicShare = shareT;
  if (kc.clinic !== plan.clinic) fin.revise.clinic = plan.clinic;
  fin.newCollections = newAll;
  fin.extraDiscount = extra > EPS ? extra : 0;
  if (fin.extraDiscount && !newAll.length) return blockFinance(`Discount ${rupee(fin.extraDiscount)} lagana hai par sheet mein koi collection nahi`);
  checkAccounts(fin, blockFinance);

  const C = round2(clinicOf(priorKeep.map((t) => ({ ...t, collectedBy: t.collector }))) + clinicOf(newAll));
  const collected = round2(priorTotal + S_of(newAll));
  const fully = M.isCaseSettleable({ packageAmount: pkgT, collected, discount: priorDiscount + fin.extraDiscount });
  const payableOpen = fully ? Math.max(0, shareT - C) : 0;
  const receivableOpen = round2(C - (fully ? Math.min(C, shareT) : 0));
  if (fully) res.notes.push(C >= shareT ? `Rebuild ke baad: clinic se lena ${rupee(receivableOpen)}` : `Rebuild ke baad: clinic ko dena ${rupee(payableOpen)}`);
  const left = planSheetSettlements({ plan, res, fin, payableOpen, receivableOpen, crmSettlements: [], caseId: kc._id, willDelete: true });

  // CRM ke jo settlements sheet mein nahi — asli payment the, rebuild ke baad wapas (same amount/date/account)
  const sheetLeft = [...plan.settlements];
  for (const old of st.settlements) {
    const amt = allocationFor(old, kc._id);
    const hit = sheetLeft.find((x) => x.direction === old.direction && Math.abs(x.amount - amt) <= EPS);
    if (hit) {
      sheetLeft.splice(sheetLeft.indexOf(hit), 1);
      continue;
    }
    const gen = (old.generatedTransactions || []).length
      ? await M.Transactions.find({ _id: { $in: old.generatedTransactions } }).select("furtherMode receiptMode").lean()
      : [];
    const open = old.direction === "WE_PAID" ? left.payableOpen : left.receivableOpen;
    if (amt - open > EPS) {
      res.review.push(`CRM ka ${old.direction} ${rupee(amt)} (${fmtDate(old.date)}) sheet mein nahi, aur rebuild ke baad open sirf ${rupee(open)} — wapas nahi lagega, haath se dekho`);
      continue;
    }
    if (old.direction === "WE_PAID") left.payableOpen = round2(left.payableOpen - amt);
    else left.receivableOpen = round2(left.receivableOpen - amt);
    fin.settlements.push({
      rowNo: "CRM",
      carry: true,
      direction: old.direction,
      amount: amt,
      date: old.date,
      mode: old.mode,
      furtherMode: gen[0]?.furtherMode ?? CONFIG.settlement.furtherMode,
      receiptMode: gen[0]?.receiptMode ?? CONFIG.settlement.receiptMode,
      marker: `CARRY-${old._id}`,
    });
    res.notes.push(`CRM ka ${old.direction} ${rupee(amt)} (${fmtDate(old.date)}) sheet mein nahi — asli payment maan ke rebuild ke baad wapas lagega`);
  }
}

function checkAccounts(fin, blockFinance) {
  for (const c of fin.newCollections) {
    if (c.collectedBy !== "US" || !c.method || c.carry) continue;
    const acct = CONFIG.usAccounts[c.method];
    if (!acct || !acct.furtherMode) blockFinance(`R${c.rowNo}: Ryan ki ${c.method} collection ka account set nahi (--${c.method}-account do)`);
  }
}

function planSheetSettlements({ plan, res, fin, payableOpen, receivableOpen, crmSettlements, caseId }) {
  const crmLeft = crmSettlements.map((s) => ({ direction: s.direction, amount: allocationFor(s, caseId), reference: s.reference || "" }));
  for (const s of plan.settlements) {
    const hit =
      crmLeft.find((x) => x.reference === s.marker) ||
      crmLeft.find((x) => x.direction === s.direction && Math.abs(x.amount - s.amount) <= EPS);
    if (hit) {
      crmLeft.splice(crmLeft.indexOf(hit), 1);
      res.notes.push(`R${s.rowNo} ${s.direction} ${rupee(s.amount)} CRM mein pehle se — skip`);
      continue;
    }
    if (!CONFIG.settlement.furtherMode) {
      res.review.push(`R${s.rowNo}: ${s.direction} ${rupee(s.amount)} skip — --settle-account nahi diya`);
      continue;
    }
    const open = s.direction === "WE_PAID" ? payableOpen : receivableOpen;
    if (s.amount - open > EPS) {
      res.review.push(
        `R${s.rowNo}: ${s.direction === "WE_PAID" ? "PAID OUT" : "PAID IN"} ${rupee(s.amount)} par case ka open ${s.direction === "WE_PAID" ? "payable" : "receivable"} sirf ${rupee(open)} — settlement skip`,
      );
      continue;
    }
    if (s.direction === "WE_PAID") payableOpen = round2(payableOpen - s.amount);
    else receivableOpen = round2(receivableOpen - s.amount);
    fin.settlements.push(s);
  }
  for (const x of crmLeft) res.notes.push(`CRM mein ${x.direction} ${rupee(x.amount)} settlement hai jo sheet mein nahi (rakha)`);
  if (plan.sheetBalance !== null && Math.abs(round2(payableOpen + receivableOpen) - plan.sheetBalance) > EPS) {
    res.notes.push(`Sheet BALANCE ${rupee(plan.sheetBalance)} · CRM ke baad open: payable ${rupee(payableOpen)}, receivable ${rupee(receivableOpen)}`);
  }
  return { payableOpen, receivableOpen };
}

// App jaisa settlement delete (DeleteLog + generated entries hatao + doc hatao)
async function deleteSettlementDoc(settlement, actor, session) {
  const { CollabSettlement, Transactions, DeleteLog } = M;
  const linkedIds = settlement.generatedTransactions || [];
  const linkedDocs = linkedIds.length ? await Transactions.find({ _id: { $in: linkedIds } }).select("transactionCategory costType amount date").session(session).lean() : [];
  await DeleteLog.create(
    [
      {
        entityType: "CollabSettlement",
        entityId: String(settlement._id),
        entityName: `${settlement.clinic} — ${settlement.direction}`,
        entityDetails: {
          clinic: settlement.clinic,
          direction: settlement.direction,
          amount: settlement.amount,
          date: settlement.date,
          mode: settlement.mode,
          reference: settlement.reference,
          remarks: `${settlement.remarks || ""} · [${CONFIG.tag}] collab sheet rebuild`,
          coveredCases: (settlement.coveredCases || []).map((c) => ({ case: String(c.case), amount: c.amount })),
          deletedTransactions: linkedDocs.map((t) => ({ id: String(t._id), category: t.transactionCategory, costType: t.costType, amount: t.amount, date: t.date })),
          createdBy: settlement.createdBy?.name,
        },
        deletedBy: actor,
        branch: settlement.clinic,
      },
    ],
    { session },
  );
  if (linkedIds.length) await Transactions.deleteMany({ _id: { $in: linkedIds } }, { session });
  await CollabSettlement.deleteOne({ _id: settlement._id }, { session });
}

// Duplicates cancel + rebuild ka purana hissa hatana — sab ek DB transaction mein.
async function teardown({ fin, actor }) {
  const { CollabCase, Transactions, Payable, Receivable } = M;
  const mongoose = (await import("mongoose")).default;
  const performedBy = { name: actor.name, email: actor.email };
  const reason = `[${CONFIG.tag}] collab sheet ke hisaab se theek kiya`;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      // Duplicates — /api/collab-settlement/cases/[id] cancel jaisa
      for (const x of fin.cancelCases) {
        for (const s of x.settlements) await deleteSettlementDoc(s, actor, session);
        const dup = await CollabCase.findById(x.case._id).session(session);
        const linked = await Transactions.find({ "collabRef.caseId": dup._id, "collabRef.settlementId": null, reversalOf: null, isReversed: { $ne: true } }).session(session);
        for (const tx of linked) await M.reverseTransaction({ transactionId: tx._id, reason: `${reason} — duplicate case cancel`, remarks: `Collab case ${dup._id} cancelled`, actor, dbSession: session });
        for (const [field, Model] of [["clinicSharePayable", Payable], ["clinicShareReceivable", Receivable]]) {
          if (!dup[field]) continue;
          const doc = await Model.findById(dup[field]).session(session);
          if (doc && !doc.isCancelled) {
            doc.isCancelled = true;
            doc.log.push({ action: "Cancelled", previousValue: "false", newValue: "true", note: `Duplicate collab case ${dup._id} cancelled (${CONFIG.tag})`, performedBy, performedAt: new Date() });
            await doc.save({ session });
          }
        }
        dup.log.push({ action: "Cancelled", previousValue: dup.status, newValue: "CANCELLED", note: `${reason} — duplicate, ${linked.length} entry reverse`, performedBy, performedAt: new Date() });
        dup.status = "CANCELLED";
        dup.clinicShareSettledAt = null;
        await dup.save({ session });
      }

      if (fin.mode !== "rebuild") return;
      const kc = await CollabCase.findById(fin.keepCase._id).session(session);
      for (const s of fin.deleteSettlements) await deleteSettlementDoc(s, actor, session);
      for (const id of fin.reverseTxIds) await M.reverseTransaction({ transactionId: id, reason, remarks: `Collab case ${kc._id} rebuild`, actor, dbSession: session });

      if (kc.clinicSharePayable) {
        const pay = await Payable.findById(kc.clinicSharePayable).session(session);
        if (pay && !pay.isCancelled) {
          pay.isCancelled = true;
          pay.log.push({ action: "Cancelled", previousValue: "false", newValue: "true", note: `${reason} — case rebuild, dobara crystallise hoga`, performedBy, performedAt: new Date() });
          await pay.save({ session });
        }
        kc.clinicSharePayable = null;
      }
      if (kc.clinicShareReceivable) {
        const [agg] = await Transactions.aggregate([
          { $match: { "collabRef.caseId": kc._id, costType: "Revenue", method: "paid_to_external" } },
          { $group: { _id: null, total: { $sum: "$amount" } } },
        ]).session(session);
        const C = round2(agg?.total || 0);
        const rec = await Receivable.findById(kc.clinicShareReceivable).session(session);
        if (rec && rec.totalAmount !== C) {
          rec.log.push({ action: "Amount Revised", previousValue: String(rec.totalAmount), newValue: String(C), note: `${reason} — clinic ka cumulative collection`, performedBy, performedAt: new Date() });
          rec.totalAmount = C;
          await rec.save({ session });
        }
      }
      const r = fin.revise || {};
      if (r.packageAmount !== undefined) {
        kc.log.push({ action: "Package Revised", previousValue: String(kc.packageAmount), newValue: String(r.packageAmount), note: reason, performedBy, performedAt: new Date() });
        kc.packageAmount = r.packageAmount;
      }
      if (r.clinicShare !== undefined) {
        kc.log.push({ action: "Share Revised", previousValue: String(kc.clinicShare), newValue: String(r.clinicShare), note: reason, performedBy, performedAt: new Date() });
        kc.clinicShare = r.clinicShare;
      }
      if (r.clinic !== undefined) {
        kc.log.push({ action: "Note Added", note: `${reason} — clinic ${kc.clinic} → ${r.clinic}`, performedBy, performedAt: new Date() });
        kc.clinic = r.clinic;
      }
      kc.clinicShareSettledAt = null;
      if (kc.status === "SETTLED") kc.status = "OPEN";
      kc.log.push({ action: "Note Added", note: `${reason} — ${fin.reverseTxIds.length} entry reverse, ${fin.deleteSettlements.length} settlement delete; sheet ki entries dobara`, performedBy, performedAt: new Date() });
      await kc.save({ session });
    });
  } finally {
    await session.endSession();
  }
}

// ===========================================================================
// November se pehle ke collab cases settle (sheet wale cases chhod ke)
// ===========================================================================
async function settlePreMonthCases(touchedCaseIds) {
  const out = [];
  if (CONFIG.preMonth === "off") return out;
  const { CollabCase } = M;
  const cases = await CollabCase.find({ createdAt: { $lt: MONTH_START }, status: { $ne: "CANCELLED" } }).sort({ createdAt: 1 });
  const when = CONFIG.preMonthDate;
  for (const c of cases) {
    if (touchedCaseIds.has(String(c._id))) continue;
    const r = { phone: "", name: "", rows: ["PRE"], clinic: c.clinic, status: "NO_CHANGE", caseId: String(c._id), actions: [], review: [], notes: [], errors: [], skippedRows: [] };
    try {
      const patient = await M.Patient.findById(c.patient).select("personal.name personal.phone").lean();
      r.name = patient?.personal?.name || "?";
      r.phone = patient?.personal?.phone || "";
      const st = await loadCaseState(c);
      const { payableOpen, receivableOpen } = await openBalances(c);
      const dues = round2(c.packageAmount - st.discount - st.collected);
      const todo = [];
      if (CONFIG.preMonth === "settle") {
        if (payableOpen > EPS) todo.push({ direction: "WE_PAID", amount: payableOpen, marker: `PRE${CONFIG.tag}-${c._id}-OUT` });
        if (receivableOpen > EPS) todo.push({ direction: "THEY_PAID", amount: receivableOpen, marker: `PRE${CONFIG.tag}-${c._id}-IN` });
        if (todo.length && !CONFIG.settlement.furtherMode) {
          r.review.push(`Open ${todo.map((t) => `${t.direction} ${rupee(t.amount)}`).join(", ")} — --settle-account nahi diya`);
          todo.length = 0;
        }
      } else if (payableOpen > EPS || receivableOpen > EPS) {
        r.notes.push(`Open payable ${rupee(payableOpen)} / receivable ${rupee(receivableOpen)} — sirf status badla`);
      }
      if (dues > EPS) r.notes.push(`Patient ke ${rupee(dues)} abhi baaki hain (case poora collect nahi hua)`);
      for (const t of todo) r.actions.push(`Settlement ${t.direction} ${rupee(t.amount)} ${fmtDate(when)}`);
      const statusChange = c.status !== "SETTLED";
      if (statusChange) r.actions.push(`Case #${String(c._id).slice(-6)} (${fmtDate(c.createdAt)}) status ${c.status} → SETTLED`);
      if (!todo.length && !statusChange) {
        out.push(r);
        continue;
      }
      if (!COMMIT) {
        r.status = r.review.length ? "PARTIAL" : "WOULD_APPLY";
        out.push(r);
        continue;
      }
      for (const t of todo) {
        await createSettlement({ collabCase: c, settlement: { ...t, date: when, rowNo: "PRE" }, actor: CONFIG.actor, remarks: `Collab settlement — ${c.clinic} · pre-${CONFIG.tag} closing` });
      }
      if (statusChange) {
        const fresh = await CollabCase.findById(c._id);
        fresh.log.push({ action: "Note Added", previousValue: fresh.status, newValue: "SETTLED", note: `[${CONFIG.tag}] November se pehle ka case settle${todo.length ? ` — ${todo.map((t) => `${t.direction} ${t.amount}`).join(", ")}` : ""}`, performedBy: { name: CONFIG.actor.name, email: CONFIG.actor.email }, performedAt: new Date() });
        fresh.status = "SETTLED";
        await fresh.save();
      }
      r.status = r.review.length ? "PARTIAL" : "DONE";
    } catch (err) {
      r.errors.push(err?.message || String(err));
      r.status = "ERROR";
    }
    out.push(r);
  }
  return out;
}

// /api/collab-settlement/settlements/create jaisa — ek DB transaction mein.
// Case pe payable/receivable na ho toh poora rollback.
async function createSettlement({ collabCase, settlement: s, actor, remarks: remarksIn }) {
  const { CollabSettlement, CollabCase, Transactions, Receivable } = M;
  const mongoose = (await import("mongoose")).default;
  const createdBy = { ...actor, date: new Date() };
  const mode = s.mode || CONFIG.settlement.mode;
  const receiptMode = s.receiptMode ?? CONFIG.settlement.receiptMode;
  const furtherMode = s.furtherMode ?? CONFIG.settlement.furtherMode;
  const remarks = remarksIn || `Collab settlement — ${collabCase.clinic} · ${CONFIG.tag} R${s.rowNo}`;

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const [doc] = await CollabSettlement.create(
        [{ clinic: collabCase.clinic, direction: s.direction, amount: s.amount, date: s.date, mode, reference: s.marker, coveredCases: [{ case: collabCase._id, amount: s.amount }], remarks, createdBy }],
        { session, ordered: true },
      );
      const fresh = await CollabCase.findById(collabCase._id).select("clinic patient procedure clinicSharePayable clinicShareReceivable").session(session);
      let tx;
      if (s.direction === "WE_PAID") {
        if (!fresh.clinicSharePayable) throw new Error(`R${s.rowNo}: case pe payable nahi bana — PAID OUT settle nahi ho sakta`);
        [tx] = await Transactions.create(
          [
            {
              transactionCategory: "EXPENSE",
              costType: "Expenses",
              expense: "Collab Clinic Payment",
              expenseType: "Collab Clinic Payment",
              expenseGiver: { type: "MANUAL", name: fresh.clinic },
              amount: s.amount,
              method: mode,
              paymentId: s.marker,
              receiptMode: "",
              furtherMode,
              branch: fresh.clinic,
              date: s.date,
              remarks,
              approvalStatus: "APPROVED",
              payableId: fresh.clinicSharePayable,
              collabRef: { settlementId: doc._id, caseId: fresh._id },
              createdBy,
            },
          ],
          { session, ordered: true },
        );
      } else {
        if (!fresh.clinicShareReceivable) throw new Error(`R${s.rowNo}: case pe receivable nahi — PAID IN settle nahi ho sakta`);
        const receivable = await Receivable.findById(fresh.clinicShareReceivable).select("revenueCategory costAlreadyRecognised isCancelled").session(session);
        if (!receivable || receivable.isCancelled) throw new Error(`R${s.rowNo}: case ka receivable cancelled / missing`);
        const cat = { transplant: "TRANSPLANT", service: "SERVICE", services: "SERVICE", medicine: "MEDICINE" }[String(receivable.revenueCategory || "").toLowerCase()];
        [tx] = await Transactions.create(
          [
            {
              transactionCategory: cat,
              procedure: fresh.procedure,
              costType: "Revenue",
              patient: fresh.patient,
              amount: s.amount,
              method: mode,
              paymentId: s.marker,
              receiptMode,
              furtherMode,
              branch: fresh.clinic,
              date: s.date,
              paymentType: "Other",
              approvalStatus: "APPROVED",
              receivableId: receivable._id,
              isSettlement: receivable.costAlreadyRecognised === true,
              collabRef: { settlementId: doc._id, caseId: fresh._id },
              createdBy,
              remarks,
            },
          ],
          { session, ordered: true },
        );
      }
      doc.generatedTransactions = [tx._id];
      await doc.save({ session });
    });
  } finally {
    await session.endSession();
  }
}

// =============================== OUTPUT ===================================

function printResult(r) {
  const icon = { DONE: "✔", WOULD_APPLY: "→", NO_CHANGE: "·", PARTIAL: "◐", REVIEW: "✖", ERROR: "!" }[r.status] || "?";
  if (r.status === "NO_CHANGE" && !VERBOSE) return;
  console.log(`\n${icon} [${r.status}] R${r.rows.join(",R")} ${r.name} · ${r.phone} · ${r.clinic || "?"}`);
  for (const a of r.actions) console.log(`    + ${a}`);
  for (const x of r.review) console.log(`    ✖ ${x}`);
  for (const e of r.errors) console.log(`    ! ${e}`);
  if (VERBOSE) for (const n of r.notes) console.log(`    i ${n}`);
}

// Test hook (fake models inject karne ke liye)
export const __test = { planSheet, processPlan, settlePreMonthCases, setModules: (m) => { M = m; }, CONFIG };

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main()
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await Promise.allSettled(globalThis.__afterTasks || []);
      try {
        const mongoose = (await import("mongoose")).default;
        await mongoose.disconnect();
      } catch {
        // ignore
      }
    });
}
