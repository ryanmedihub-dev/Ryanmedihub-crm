// ===========================================================================
// scripts/sync-collab-payin-payout.mjs   —   SINGLE FILE (sheet data isi mein)
//
// November collab sheet ka PAY IN / PAID IN / PAY OUT / PAID OUT CRM mein:
//
//   PAY OUT  = clinic ko kitna dena hai      → case ka PAYABLE (total)
//   PAID OUT = usme se kitna de diya         → payable pe "paid" (settled)
//   PAY IN   = clinic se kitna lena hai      → case ka RECEIVABLE (total)
//   PAID IN  = usme se kitna mil gaya        → receivable pe "received" (settled)
//   Baaki (PAY − PAID) CRM mein PENDING dikhega.
//
// CLOSE BOOK PE ZERO ASAR — kaise:
//   • Paid/received ki settlement entries "offset_settlement" (non-cash) method
//     se, BINA account (furtherMode) ke banti hain. Close book ke account
//     balance / ledger / cash flow / balance sheet sirf account wali cash
//     entries ginte hain → in pe asar ₹0. Asli paisa aapki cash book mein
//     pehle se hai, isliye dobara nahi gina jaata.
//   • Settlement entries payable/receivable se judi hain → P&L inhe nahi ginta.
//   • Naye payable/receivable "excludeFromPnl" ke saath bante hain → P&L pe ₹0.
//   • Existing payable/receivable ka total NAHI badalta (P&L same rehta hai);
//     farak "adjustment" se theek hota hai: pending zyada → non-cash
//     adjustment settlement; pending kam → alag adjustment payable/receivable
//     (excludeFromPnl).
//   • Koi purani entry delete / reverse nahi hoti.
//
// SAFETY: default DRY RUN · --commit --confirm=SYNC_PAYIN_PAYOUT · DB name
// check · idempotent (dobara chalao → kuch double nahi) · har case ek DB
// transaction mein · report scripts/reports/ mein.
//
// RUN (project root se, ek line — PowerShell):
//   node --env-file=.env scripts/sync-collab-payin-payout.mjs
//   node --env-file=.env scripts/sync-collab-payin-payout.mjs --commit --confirm=SYNC_PAYIN_PAYOUT
//
// FLAGS
//   --only-phone=9876543210   sirf ek patient
//   --expect-db=test
//   --verbose                 har patient ki detail (notes bhi)
// ===========================================================================

import { register } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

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

// Sheet ki rows jinme PAY IN / PAID IN / PAY OUT / PAID OUT mein kuch hai.
// Dates DD-MM-YYYY (Excel ki ulti dates pehle hi theek).
const PAY_ROWS = [
  {"row": 2, "name": "IRFAN", "date": "01-11-2026", "phone": "8949660911", "location": "JAIPUR", "payIn": null, "paidIn": null, "payOut": 20000, "paidOut": 20000, "balance": null, "remarks": "Loan Done"},
  {"row": 5, "name": "ARVIND", "date": "01-11-2026", "phone": "7049534341", "location": "BHOPAL", "payIn": 20000, "paidIn": 20000, "payOut": null, "paidOut": null, "balance": null, "remarks": "10k booking amount paid at clinic last month."},
  {"row": 8, "name": "MERAJ ANSARI", "date": "01-11-2026", "phone": "8709185951", "location": "PATNA", "payIn": 25000, "paidIn": 25000, "payOut": null, "paidOut": null, "balance": null, "remarks": "Booking amount 5k paid last month"},
  {"row": 13, "name": "SAJAN KUMAR", "date": "01-11-2026", "phone": "8629866571", "location": "CHANDIGARH", "payIn": null, "paidIn": null, "payOut": 26000, "paidOut": 25000, "balance": null, "remarks": "Loan Done"},
  {"row": 21, "name": "XAVIER BURH", "date": "01-11-2026", "phone": "8249110891", "location": "BANGALORE", "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": 25000, "balance": null, "remarks": "Loan Done"},
  {"row": 22, "name": "SAIFUL RAHMAN", "date": "01-11-2026", "phone": "9330184260", "location": "KOLKATA", "payIn": null, "paidIn": null, "payOut": 20000, "paidOut": null, "balance": null, "remarks": "Loan Done"},
  {"row": 23, "name": "DALAPAT", "date": "01-11-2026", "phone": "8003004437", "location": "AHEMDABAD", "payIn": null, "paidIn": null, "payOut": 26800, "paidOut": null, "balance": null, "remarks": "Loan Done"},
  {"row": 25, "name": "KARAN", "date": "02-11-2026", "phone": "9694915316", "location": "AHEMDABAD", "payIn": 23602, "paidIn": 23602, "payOut": null, "paidOut": null, "balance": null, "remarks": "Surgery postponed because of severe scalp infection"},
  {"row": 27, "name": "MANISH", "date": "02-11-2026", "phone": "8250707028", "location": "KOLKATA", "payIn": null, "paidIn": null, "payOut": 20000, "paidOut": 20000, "balance": null, "remarks": null},
  {"row": 30, "name": "AKHILESH KUMAR", "date": "02-11-2026", "phone": "9142215991", "location": "PATNA", "payIn": null, "paidIn": null, "payOut": 20000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 36, "name": "AVINASH", "date": "03-11-2026", "phone": "8252241447", "location": "PATNA", "payIn": 1200, "paidIn": 1200, "payOut": 20000, "paidOut": 20000, "balance": null, "remarks": null},
  {"row": 38, "name": "MANOJ VISHWAKARMA", "date": "03-11-2026", "phone": "7610474747", "location": "INDORE", "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 39, "name": "TARUN", "date": "03-11-2026", "phone": "9669007605", "location": "INDORE", "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": 25000, "balance": null, "remarks": "Planned for 25 Jannuary"},
  {"row": 47, "name": "ARSHAD", "date": "04-11-2026", "phone": "9929185952", "location": "AHEMDABAD", "payIn": null, "paidIn": null, "payOut": 26800, "paidOut": 26800, "balance": null, "remarks": null},
  {"row": 49, "name": "SACHIN", "date": "04-11-2026", "phone": "7665955629", "location": "INDORE", "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": 25000, "balance": null, "remarks": null},
  {"row": 50, "name": "LAKSHMIKANT", "date": "04-11-2026", "phone": "8978573294", "location": "AHEMDABAD", "payIn": null, "paidIn": null, "payOut": 26800, "paidOut": 23200, "balance": null, "remarks": null},
  {"row": 59, "name": "MOHIT", "date": "06-11-2026", "phone": "9525906281", "location": "AHEMDABAD", "payIn": 30133, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Surgery booked for 23-November"},
  {"row": 60, "name": "AMAN", "date": "06-11-2026", "phone": "8810568857", "location": "BANGALORE", "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": 25000, "balance": null, "remarks": null},
  {"row": 62, "name": "AMIR ANSARI KHAN", "date": "06-11-2026", "phone": "9557466846", "location": "DEHRADUN", "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 71, "name": "SANJIT", "date": "07-11-2026", "phone": "9317710564", "location": "KOLKATA", "payIn": 20000, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 80, "name": "KRIPAL SINGH", "date": "07-11-2026", "phone": "8511233535", "location": "AHEMDABAD", "payIn": null, "paidIn": null, "payOut": 26800, "paidOut": null, "balance": null, "remarks": "Surgery booked for 17-November"},
  {"row": 81, "name": "Jagarnath", "date": "07-11-2026", "phone": "7061911098", "location": "BANGALORE", "payIn": 0, "paidIn": null, "payOut": 30000, "paidOut": 30000, "balance": null, "remarks": null},
  {"row": 82, "name": "ANEES", "date": "09-11-2026", "phone": "9945366602", "location": "BANGALORE", "payIn": null, "paidIn": null, "payOut": 37000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 83, "name": "AMAN KUMAR", "date": "09-11-2026", "phone": "6202367274", "location": "JAMSHEDPUR", "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": 25000, "balance": null, "remarks": null},
  {"row": 85, "name": "RISHIKESH OSWAL", "date": "10-11-2026", "phone": "8305077407", "location": "INDORE", "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 87, "name": "DEV KISHAN JOSHI", "date": "10-11-2026", "phone": "6378681611", "location": "JAIPUR", "payIn": null, "paidIn": null, "payOut": 20000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 89, "name": "VARUN", "date": "11-11-2026", "phone": "9964787781", "location": "BANGALORE", "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 95, "name": "SIBANANDA SETHY", "date": "11-11-2026", "phone": "8144352070", "location": "RANCHI", "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 97, "name": "ASHWIN MUDE", "date": "12-11-2026", "phone": "8468990526", "location": "NAGPUR", "payIn": 4000, "paidIn": 4000, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 103, "name": "SOHEIL", "date": "12-11-2026", "phone": "78696 79656", "location": "INDORE", "payIn": 20000, "paidIn": 11000, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 106, "name": "KADIR SHAHID", "date": "13-11-2026", "phone": "9767674535", "location": "NAGPUR", "payIn": 20000, "paidIn": 20000, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 111, "name": "SHEIKHAR SHAON", "date": "13-11-2026", "phone": "8372041395", "location": "KOLKATA", "payIn": null, "paidIn": null, "payOut": 20000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 113, "name": "YASH", "date": "13-11-2026", "phone": "9106381885", "location": "AHEMDABAD", "payIn": null, "paidIn": null, "payOut": 26800, "paidOut": null, "balance": 26800, "remarks": "Loan done pt. Visited on 15 November for Blood test."},
  {"row": 114, "name": "ANUJ", "date": "14-11-2026", "phone": "8269909060", "location": "AHEMDABAD", "payIn": 23200, "paidIn": null, "payOut": 0, "paidOut": null, "balance": 23200, "remarks": "Full payment done."},
  {"row": 115, "name": "Harshit", "date": "14-11-2026", "phone": "9004952702", "location": "JAIPUR", "payIn": 0, "paidIn": null, "payOut": 0, "paidOut": null, "balance": null, "remarks": "Surgery plan by December end"},
  {"row": 116, "name": "Biplab", "date": "14-11-2026", "phone": "9679213315", "location": "BANGALORE", "payIn": 0, "paidIn": null, "payOut": 0, "paidOut": null, "balance": null, "remarks": "Needs time till 16 dec for confirming"},
  {"row": 117, "name": "Rahul chavda", "date": "14-11-2026", "phone": "6352035354", "location": "AHEMDABAD", "payIn": 0, "paidIn": null, "payOut": 0, "paidOut": null, "balance": null, "remarks": "Plan by 2nd week of December"},
  {"row": 118, "name": "Animesh Mistri", "date": "14-11-2026", "phone": "8597469451", "location": "KOLKATA", "payIn": 0, "paidIn": null, "payOut": 20000, "paidOut": 20000, "balance": 20000, "remarks": "Loan Done"},
  {"row": 119, "name": "Laltu mahato", "date": "14-11-2026", "phone": "9635366251", "location": "KOLKATA", "payIn": 0, "paidIn": null, "payOut": 0, "paidOut": null, "balance": null, "remarks": "Needs some time to think."},
  {"row": 120, "name": "Arshad khan", "date": "14-11-2026", "phone": "7879331348", "location": "INDORE", "payIn": 0, "paidIn": null, "payOut": 0, "paidOut": null, "balance": null, "remarks": "Plan in few days"},
  {"row": 121, "name": "Bhola", "date": "15-11-2026", "phone": "8755184943", "location": "DEHRADUN", "payIn": 0, "paidIn": null, "payOut": 0, "paidOut": null, "balance": null, "remarks": "PKG provided 45k. pt ka abhi budget nahi hai HT ka"},
  {"row": 122, "name": "Akshay sharma", "date": "15-11-2026", "phone": "7023454856", "location": "JAIPUR", "payIn": 0, "paidIn": null, "payOut": 20000, "paidOut": 20000, "balance": 20000, "remarks": "Loan done pt."},
  {"row": 132, "name": "Devi Prasad verma", "date": "15-11-2026", "phone": "8120767585", "location": "INDORE", "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": null, "balance": null, "remarks": "Loan Done"},
  {"row": 145, "name": "Satish Bhai", "date": "17-11-2026", "phone": "6353794890", "location": "AHEMDABAD", "payIn": null, "paidIn": null, "payOut": 26800, "paidOut": null, "balance": null, "remarks": "Loan Done"},
  {"row": 146, "name": "Firoz", "date": "17-11-2026", "phone": "8193903406", "location": "BANGALORE", "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": 25000, "balance": null, "remarks": "Loan Done"},
  {"row": 155, "name": "Maheshwar", "date": "18-11-2026", "phone": "87924 62582", "location": "BANGALORE", "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 166, "name": "Samim ansari", "date": "19-11-2026", "phone": "74938 30994", "location": "PATNA", "payIn": null, "paidIn": null, "payOut": 20000, "paidOut": 20000, "balance": null, "remarks": null},
  {"row": 170, "name": "Mantu", "date": "19-11-2026", "phone": "96954 69744", "location": "LUCKNOW", "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": 25000, "balance": null, "remarks": null},
  {"row": 171, "name": "Manaj", "date": "19-11-2026", "phone": "89278 32157", "location": "KOLKATA", "payIn": null, "paidIn": null, "payOut": 20000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 172, "name": "Jagarnath", "date": "19-11-2026", "phone": "7061911098", "location": "BANGALORE", "payIn": 0, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Loan done pt. Visited on 15 November for Blood test."},
  {"row": 180, "name": "Jay", "date": "20-11-2026", "phone": "7203067404", "location": "AHEMDABAD", "payIn": null, "paidIn": null, "payOut": 26800, "paidOut": null, "balance": null, "remarks": "Loan processing hampered."},
  {"row": 183, "name": "Mohd Aziz", "date": "20-11-2026", "phone": "9636055583", "location": "JAIPUR", "payIn": null, "paidIn": null, "payOut": 20000, "paidOut": 20000, "balance": null, "remarks": null},
  {"row": 186, "name": "Pallav jain", "date": "20-11-2026", "phone": "8878478256", "location": "BHOPAL", "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 187, "name": "Mrityunjoy", "date": "20-11-2026", "phone": "7074062994", "location": "KOLKATA", "payIn": null, "paidIn": null, "payOut": 20000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 189, "name": "Danish Akhtar", "date": "20-11-2026", "phone": "9425266469", "location": "BANGALORE", "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": 25000, "balance": null, "remarks": "5K Booking amount paid in October"},
  {"row": 190, "name": "Rajiv Ranjan rai", "date": "21-11-2026", "phone": "7054443680", "location": "LUCKNOW", "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": 25000, "balance": null, "remarks": null},
  {"row": 192, "name": "Antu Kumar", "date": "21-11-2026", "phone": "7001293972", "location": "KOLKATA", "payIn": 35000, "paidIn": 35000, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 193, "name": "BALRAM PATIDAR", "date": "21-11-2026", "phone": "8964818010", "location": "INDORE", "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 194, "name": "Suhail khan", "date": "21-11-2026", "phone": "9380789003", "location": "BANGALORE", "payIn": null, "paidIn": null, "payOut": 30000, "paidOut": 30000, "balance": null, "remarks": null},
  {"row": 195, "name": "Nitin", "date": "21-11-2026", "phone": "9374177760", "location": "AHEMDABAD", "payIn": 34646, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": "Surgery on 5 december"},
  {"row": 210, "name": "Dipak verma", "date": "23-11-2026", "phone": "6351225618", "location": "AHEMDABAD", "payIn": 16744, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 216, "name": "Md. Imran", "date": "23-11-2026", "phone": "9353625687", "location": "BANGALORE", "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 222, "name": "Aliya", "date": "23-11-2026", "phone": "9045240210", "location": "CHANDIGARH", "payIn": 14000, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 223, "name": "Prem Kumar", "date": "23-11-2026", "phone": "9525382748", "location": "PATNA", "payIn": null, "paidIn": null, "payOut": 20000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 228, "name": "Mohsin", "date": "25-11-2026", "phone": "9426729375", "location": "AHEMDABAD", "payIn": null, "paidIn": null, "payOut": 26800, "paidOut": null, "balance": null, "remarks": null},
  {"row": 229, "name": "Papai mondal", "date": "25-11-2026", "phone": "9330699471", "location": "KOLKATA", "payIn": 5000, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 231, "name": "Prashant", "date": "25-11-2026", "phone": "9826911020", "location": "INDORE", "payIn": 1000, "paidIn": null, "payOut": 25000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 232, "name": "Hardevsinh", "date": "25-11-2026", "phone": "9898833196", "location": "AHEMDABAD", "payIn": null, "paidIn": null, "payOut": 26800, "paidOut": null, "balance": null, "remarks": null},
  {"row": 233, "name": "Suresh", "date": "26-11-2026", "phone": "9340638039", "location": "INDORE", "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 234, "name": "Vinod", "date": "26-11-2026", "phone": "7000268472", "location": "INDORE", "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 238, "name": "Praduman", "date": "27-11-2026", "phone": "9824756194", "location": "AHEMDABAD", "payIn": null, "paidIn": null, "payOut": 26800, "paidOut": null, "balance": null, "remarks": "Will discuss at home and tell by tomorrow"},
  {"row": 245, "name": "Sahil khan", "date": "27-11-2026", "phone": "8619934285", "location": "JAIPUR", "payIn": 500, "paidIn": null, "payOut": 20000, "paidOut": null, "balance": null, "remarks": "Loan done pt."},
  {"row": 246, "name": "Rithik kumar", "date": "28-11-2026", "phone": "9905446374", "location": "RANCHI", "payIn": null, "paidIn": null, "payOut": 25000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 247, "name": "Subodh", "date": "28-11-2026", "phone": "6206894581", "location": "PATNA", "payIn": null, "paidIn": null, "payOut": 20000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 248, "name": "Ashok", "date": "28-11-2026", "phone": "7878038295", "location": "AHEMDABAD", "payIn": null, "paidIn": null, "payOut": 26800, "paidOut": null, "balance": null, "remarks": null},
  {"row": 249, "name": "Rajvir sharma", "date": "28-11-2026", "phone": "9931478027", "location": "PATNA", "payIn": null, "paidIn": null, "payOut": 20000, "paidOut": null, "balance": null, "remarks": null},
  {"row": 250, "name": "Samim Gazi", "date": "28-11-2026", "phone": "9346436737", "location": "KOLKATA", "payIn": 2000, "paidIn": null, "payOut": null, "paidOut": null, "balance": null, "remarks": null},
  {"row": 274, "name": "Vinod", "date": "29-11-2026", "phone": "9625208168", "location": "CHANDIGARH", "payIn": null, "paidIn": null, "payOut": 26000, "paidOut": null, "balance": null, "remarks": null}
];

// ================================ CLI =====================================
const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n, f = "") => {
  const hit = [...args].reverse().find((a) => a.startsWith(`--${n}=`));
  return hit ? hit.slice(n.length + 3) : f;
};
const COMMIT = flag("commit");
const CONFIRM = "SYNC_PAYIN_PAYOUT";
const VERBOSE = flag("verbose");
const ONLY_PHONE = opt("only-phone");
const EXPECT_DB = opt("expect-db", "test");

const ACTOR = { name: "Collab PayIn-PayOut Sync", email: "admin@ryanclinic.com", branch: "All" };
const PERFORMED_BY = { name: ACTOR.name, email: ACTOR.email };
const TAG = "PAYSYNC";
const OFFSET_METHOD = "offset_settlement"; // non-cash → close book mein nahi
const EPS = 1;
const TRANSPLANT = ["Sapphire FUE", "DHI", "Turkish DHI", "Beard Transplant"];

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const rupee = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" }) : "—");
const csvCell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
const sid = (x) => (x ? String(x) : "");
const short = (x) => `#${sid(x).slice(-6)}`;
const num = (v) => (v === null || v === undefined || v === "" ? null : Number(v));
function parseDate(s) {
  const m = String(s || "").match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
  return m ? new Date(Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1]), 6, 30)) : new Date();
}
function normalizePhone(v) {
  const digits = String(v || "").replace(/\D/g, "");
  return digits.length > 10 ? digits.slice(-10) : digits;
}

// ================================ APP =====================================
let M;
async function loadApp() {
  const [db, Patient, CollabCase, CollabSettlement, Transactions, Payable, Receivable, cache] = await Promise.all([
    import("@/lib/db"),
    import("@/models/Patient"),
    import("@/models/CollabCase"),
    import("@/models/CollabSettlement"),
    import("@/models/Transactions"),
    import("@/models/Payable"),
    import("@/models/Receivable"),
    import("@/lib/cache"),
  ]);
  return {
    dbConnect: db.default,
    Patient: Patient.default,
    CollabCase: CollabCase.default,
    CollabSettlement: CollabSettlement.default,
    Transactions: Transactions.default,
    Payable: Payable.default,
    Receivable: Receivable.default,
    cacheInvalidate: cache.cacheInvalidate,
  };
}

// ============================ SHEET → TARGETS =============================
function buildTargets() {
  const groups = new Map();
  for (const r of PAY_ROWS) {
    const phone = normalizePhone(r.phone);
    if (!groups.has(phone)) groups.set(phone, []);
    groups.get(phone).push(r);
  }
  const out = [];
  for (const [phone, rows] of groups) {
    const sideOf = (totalKey, paidKey) => {
      const present = rows.some((r) => num(r[totalKey]) !== null || num(r[paidKey]) !== null);
      if (!present) return null;
      let total = round2(rows.reduce((s, r) => s + (num(r[totalKey]) || 0), 0));
      const paid = round2(rows.reduce((s, r) => s + (num(r[paidKey]) || 0), 0));
      const note = paid > total + EPS ? `PAID ${rupee(paid)} PAY ${rupee(total)} se zyada — total ${rupee(paid)} maana` : null;
      if (paid > total) total = paid;
      return { total, paid, pending: round2(total - paid), note };
    };
    const balRow = rows.find((r) => num(r.balance) !== null);
    out.push({
      phone,
      rows: rows.map((r) => r.row),
      name: rows[0].name,
      location: rows[0].location,
      date: parseDate(rows[rows.length - 1].date),
      payable: sideOf("payOut", "paidOut"), // clinic ko dena
      receivable: sideOf("payIn", "paidIn"), // clinic se lena
      sheetBalance: balRow ? num(balRow.balance) : null,
      remarks: rows.map((r) => r.remarks).filter(Boolean).join(" · "),
    });
  }
  return out;
}

// ============================== PER PATIENT ===============================
async function sumAmount(match) {
  const [agg] = await M.Transactions.aggregate([{ $match: match }, { $group: { _id: null, total: { $sum: "$amount" } } }]);
  return round2(agg?.total || 0);
}

async function loadSide(collabCase, side) {
  const Model = side === "payable" ? M.Payable : M.Receivable;
  const field = side === "payable" ? "clinicSharePayable" : "clinicShareReceivable";
  const key = side === "payable" ? "payableId" : "receivableId";
  let main = collabCase[field] ? await Model.findById(collabCase[field]).lean() : null;
  let uncancel = false;
  if (main?.isCancelled) {
    // [FRESH START] wale close ne cancel kiya tha → wapas
    const freshStart = (main.log || []).some((l) => /^\[FRESH START\]/.test(l.note || ""));
    if (freshStart) uncancel = true;
    else main = null;
  }
  const adj = await Model.find({ relatedPatient: collabCase.patient, remarks: new RegExp(`\\[${TAG}-ADJ\\] case ${sid(collabCase._id)}`), isCancelled: { $ne: true } }).lean();
  const docs = [main, ...adj].filter(Boolean);
  let total = 0;
  let paid = 0;
  for (const d of docs) {
    total += d.totalAmount || 0;
    paid += await sumAmount({ [key]: d._id, approvalStatus: "APPROVED" });
  }
  return { main, adj: adj[0] || null, uncancel, total: round2(total), paid: round2(paid) };
}

async function processTarget(t) {
  const r = { phone: t.phone, name: t.name, rows: t.rows, clinic: "", caseId: "", status: "NO_CHANGE", actions: [], review: [], notes: [], errors: [] };
  const { Patient, CollabCase, Transactions } = M;
  const patients = await Patient.find({ $or: [{ "personal.phoneNormalized": t.phone }, { "personal.phone": { $in: [t.phone, `+91${t.phone}`, `91${t.phone}`] } }] }).select("personal.name").lean();
  if (t.phone.length !== 10) {
    r.review.push(`Phone "${t.phone}" 10 digit ka nahi`);
    r.status = "REVIEW";
    return { r };
  }
  if (!patients.length) {
    r.review.push("CRM mein is number ka patient nahi mila");
    r.status = "REVIEW";
    return { r };
  }
  if (patients.length > 1) {
    r.review.push(`Is number ke ${patients.length} patients`);
    r.status = "REVIEW";
    return { r };
  }
  const cases = await CollabCase.find({ patient: patients[0]._id, status: { $ne: "CANCELLED" } }).lean();
  if (!cases.length) {
    r.review.push("Patient ka koi active collab case nahi");
    r.status = "REVIEW";
    return { r };
  }
  let kc = cases[0];
  if (cases.length > 1) {
    const withCollected = [];
    for (const c of cases) {
      const collected = await sumAmount({ "collabRef.caseId": c._id, costType: "Revenue", receivableId: null, "collabRef.crystallisation": { $ne: true } });
      withCollected.push({ c, collected });
    }
    withCollected.sort((a, b) => b.collected - a.collected || new Date(b.c.createdAt) - new Date(a.c.createdAt));
    kc = withCollected[0].c;
    r.notes.push(`${cases.length} active cases (duplicate) — ${short(kc._id)} liya (sabse zyada collection)`);
  }
  r.caseId = sid(kc._id);
  r.clinic = kc.clinic;

  const plan = { kc, sides: [], statusTo: null };
  let pendingAfter = 0;
  for (const side of ["payable", "receivable"]) {
    const target = t[side];
    const label = side === "payable" ? "Clinic ko dena (payable)" : "Clinic se lena (receivable)";
    const direction = side === "payable" ? "WE_PAID" : "THEY_PAID";
    const cur = await loadSide(kc, side);
    if (!target) {
      pendingAfter += Math.max(0, cur.total - cur.paid);
      continue;
    }
    if (target.note) r.notes.push(`${label}: ${target.note}`);
    const sp = { side, direction, target, cur, create: null, uncancel: cur.uncancel, settle: [], adjDoc: null };

    let total = cur.total;
    let paid = cur.paid;
    if (!cur.main && target.total > EPS) {
      sp.create = target.total;
      total += target.total;
    }
    if (cur.uncancel) r.actions.push(`${label}: [FRESH START] ka cancel hataya (wapas chalu)`);

    // 1. Sheet ka PAID jo CRM mein nahi
    const paidGap = round2(target.paid - paid);
    if (paidGap > EPS) {
      sp.settle.push({ kind: "PAID", amount: paidGap, marker: `${TAG}-${r.caseId}-${direction}-PAID` });
      paid = round2(paid + paidGap);
    } else if (paidGap < -EPS) {
      r.notes.push(`${label}: CRM mein ${rupee(cur.paid)} paid hai, sheet mein ${rupee(target.paid)} — CRM ki asli entries rakhi`);
    }
    // 2. Pending ko sheet jaisa
    const wantPending = round2(target.total - target.paid);
    const D = round2(total - paid - wantPending);
    if (D > EPS) {
      sp.settle.push({ kind: "ADJ", amount: D, marker: `${TAG}-${r.caseId}-${direction}-ADJ` });
      paid = round2(paid + D);
    } else if (D < -EPS) {
      sp.adjDoc = { amount: -D, existing: cur.adj };
      total = round2(total - D);
    }
    pendingAfter += Math.max(0, round2(total - paid));

    const bits = [];
    if (sp.create) bits.push(`naya ${side} ${rupee(sp.create)} banega`);
    for (const s of sp.settle) bits.push(s.kind === "PAID" ? `paid ${rupee(s.amount)} (non-cash, cash book mein pehle se)` : `adjustment ${rupee(s.amount)} (pending kam)`);
    if (sp.adjDoc) bits.push(`${sp.adjDoc.existing ? "adjustment " + side + " badhega" : "adjustment " + side + " banega"} ${rupee(sp.adjDoc.amount)} (pending zyada)`);
    if (bits.length || sp.uncancel) {
      r.actions.push(`${label}: CRM ${rupee(cur.total)} / paid ${rupee(cur.paid)} → sheet ${rupee(target.total)} / paid ${rupee(target.paid)} · ${bits.join(", ")} · pending ${rupee(wantPending)}`);
      plan.sides.push(sp);
    } else {
      r.notes.push(`${label}: CRM pehle se sheet jaisa (${rupee(target.total)}, paid ${rupee(target.paid)})`);
    }
  }

  const wantStatus = pendingAfter > EPS ? "OPEN" : "SETTLED";
  if (kc.status !== wantStatus && (plan.sides.length || kc.status === "SETTLED")) {
    plan.statusTo = wantStatus;
    r.actions.push(`Case status ${kc.status} → ${wantStatus}`);
  }
  if (t.sheetBalance !== null && Math.abs(t.sheetBalance - pendingAfter) > EPS) {
    r.notes.push(`Sheet BALANCE ${rupee(t.sheetBalance)}, CRM pending (dono milake) ${rupee(pendingAfter)}`);
  }
  if (t.remarks) r.notes.push(`Remark: ${t.remarks}`);

  r.status = r.actions.length ? "WOULD_APPLY" : "NO_CHANGE";
  return { r, plan };
}

async function applyPlan(t, plan, r) {
  const { CollabCase, CollabSettlement, Transactions, Payable, Receivable } = M;
  const mongoose = (await import("mongoose")).default;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const kc = await CollabCase.findById(plan.kc._id).session(session);
      const createdBy = { ...ACTOR, date: new Date() };
      for (const sp of plan.sides) {
        const isPay = sp.side === "payable";
        const Model = isPay ? Payable : Receivable;
        const field = isPay ? "clinicSharePayable" : "clinicShareReceivable";

        // Main doc
        let main = kc[field] ? await Model.findById(kc[field]).session(session) : null;
        if (main && main.isCancelled && sp.uncancel) {
          main.isCancelled = false;
          main.log.push({ action: "Note Added", note: `[${TAG}] [FRESH START] cancel hataya — sheet ke PAY ${isPay ? "OUT" : "IN"} ke hisaab se chalu`, performedBy: PERFORMED_BY, performedAt: new Date() });
          await main.save({ session });
        } else if (main && main.isCancelled) {
          main = null;
        }
        if (!main && sp.create) {
          const base = {
            totalAmount: sp.create,
            branch: kc.clinic,
            relatedPatient: kc.patient,
            excludeFromPnl: true,
            createdBy,
            log: [{ action: "Created", newValue: String(sp.create), note: `[${TAG}] collab sheet PAY ${isPay ? "OUT" : "IN"} — P&L se bahar`, performedBy: PERFORMED_BY, performedAt: new Date() }],
          };
          [main] = await Model.create(
            [
              isPay
                ? { ...base, payee: { kind: "COLLAB_CLINIC", label: kc.clinic }, purpose: "COLLAB_CLINIC", expenseCategory: "Collab Clinic Payment", expenseSubType: "Collab Clinic Payment", costAlreadyRecognised: false, remarks: `[${TAG}] Collab clinic fee — sheet PAY OUT (case ${kc._id})` }
                : { ...base, payer: { kind: "COLLAB_CLINIC", label: kc.clinic }, purpose: "COLLAB_SETTLEMENT", revenueCategory: TRANSPLANT.includes(kc.procedure) ? "TRANSPLANT" : kc.procedure === "Medicine" ? "MEDICINE" : "SERVICE", costAlreadyRecognised: true, remarks: `[${TAG}] Collab settlement — sheet PAY IN (case ${kc._id})` },
            ],
            { session, ordered: true },
          );
          kc[field] = main._id;
        }

        // Adjustment doc (pending zyada chahiye) — excludeFromPnl
        if (sp.adjDoc) {
          if (sp.adjDoc.existing) {
            const adj = await Model.findById(sp.adjDoc.existing._id).session(session);
            adj.log.push({ action: "Amount Revised", previousValue: String(adj.totalAmount), newValue: String(round2(adj.totalAmount + sp.adjDoc.amount)), note: `[${TAG}] sheet ke pending ke hisaab se`, performedBy: PERFORMED_BY, performedAt: new Date() });
            adj.totalAmount = round2(adj.totalAmount + sp.adjDoc.amount);
            await adj.save({ session });
          } else {
            const base = {
              totalAmount: sp.adjDoc.amount,
              branch: kc.clinic,
              relatedPatient: kc.patient,
              excludeFromPnl: true,
              createdBy,
              remarks: `[${TAG}-ADJ] case ${kc._id} — collab sheet ka baaki pending (main ${isPay ? "payable" : "receivable"} se upar)`,
              log: [{ action: "Created", newValue: String(sp.adjDoc.amount), note: `[${TAG}] sheet ka pending CRM se zyada tha — P&L se bahar`, performedBy: PERFORMED_BY, performedAt: new Date() }],
            };
            await Model.create(
              [
                isPay
                  ? { ...base, payee: { kind: "COLLAB_CLINIC", label: kc.clinic }, purpose: "COLLAB_CLINIC", expenseCategory: "Collab Clinic Payment", expenseSubType: "Collab Clinic Payment", costAlreadyRecognised: false }
                  : { ...base, payer: { kind: "COLLAB_CLINIC", label: kc.clinic }, purpose: "COLLAB_SETTLEMENT", revenueCategory: TRANSPLANT.includes(kc.procedure) ? "TRANSPLANT" : "SERVICE", costAlreadyRecognised: true },
              ],
              { session, ordered: true },
            );
          }
        }

        // Non-cash settlements (main doc pe)
        for (const s of sp.settle) {
          if (await CollabSettlement.exists({ reference: s.marker }).session(session)) continue;
          if (!main) throw new Error(`${sp.side} doc nahi mila — ${s.kind} settlement nahi lag sakta`);
          const remarks =
            s.kind === "PAID"
              ? `[${TAG}] Collab sheet PAID ${isPay ? "OUT" : "IN"} — asli paisa cash book mein pehle se, ye sirf collab hisaab (non-cash)`
              : `[${TAG}] Collab sheet ke pending ke hisaab se adjustment (non-cash, cash book pe asar nahi)`;
          const [doc] = await CollabSettlement.create(
            [{ clinic: kc.clinic, direction: sp.direction, amount: s.amount, date: t.date, mode: "other", reference: s.marker, coveredCases: [{ case: kc._id, amount: s.amount }], remarks, createdBy }],
            { session, ordered: true },
          );
          const common = { amount: s.amount, method: OFFSET_METHOD, paymentId: s.marker, receiptMode: "", furtherMode: "", branch: kc.clinic, date: t.date, remarks, approvalStatus: "APPROVED", collabRef: { settlementId: doc._id, caseId: kc._id }, createdBy };
          const [tx] = await Transactions.create(
            [
              isPay
                ? { ...common, transactionCategory: "EXPENSE", costType: "Expenses", expense: "Collab Clinic Payment", expenseType: "Collab Clinic Payment", expenseGiver: { type: "MANUAL", name: kc.clinic }, payableId: main._id }
                : { ...common, transactionCategory: main.revenueCategory ? String(main.revenueCategory).toUpperCase() : "SERVICE", procedure: kc.procedure, costType: "Revenue", patient: kc.patient, paymentType: "Other", receivableId: main._id, isSettlement: main.costAlreadyRecognised === true },
            ],
            { session, ordered: true },
          );
          doc.generatedTransactions = [tx._id];
          await doc.save({ session });
        }
      }
      if (plan.statusTo) {
        kc.log.push({ action: "Note Added", previousValue: kc.status, newValue: plan.statusTo, note: `[${TAG}] collab sheet ke PAY IN / PAY OUT ke hisaab se`, performedBy: PERFORMED_BY, performedAt: new Date() });
        kc.status = plan.statusTo;
      } else if (plan.sides.length) {
        kc.log.push({ action: "Note Added", note: `[${TAG}] collab sheet ke PAY IN / PAY OUT se payable/receivable sync (non-cash)`, performedBy: PERFORMED_BY, performedAt: new Date() });
      }
      await kc.save({ session });
    });
    r.status = "DONE";
  } catch (err) {
    r.errors.push(err?.message || String(err));
    r.status = "ERROR";
  } finally {
    await session.endSession();
  }
}

// ================================ MAIN ====================================
function printResult(r) {
  if (r.status === "NO_CHANGE" && !VERBOSE) return;
  const icon = { DONE: "✔", WOULD_APPLY: "→", NO_CHANGE: "·", REVIEW: "✖", ERROR: "!" }[r.status] || "?";
  console.log(`\n${icon} [${r.status}] R${r.rows.join(",R")} ${r.name} · ${r.phone} · ${r.clinic || "?"}${r.caseId ? ` · case ${short(r.caseId)}` : ""}`);
  for (const a of r.actions) console.log(`    + ${a}`);
  for (const x of r.review) console.log(`    ✖ ${x}`);
  for (const e of r.errors) console.log(`    ! ${e}`);
  if (VERBOSE) for (const n of r.notes) console.log(`    i ${n}`);
}

async function main() {
  if (!process.env.MONGODB_URI) {
    console.error("MONGODB_URI set nahi. Aise chalao: node --env-file=.env scripts/sync-collab-payin-payout.mjs");
    process.exit(1);
  }
  if (COMMIT && opt("confirm") !== CONFIRM) {
    console.error(`--commit ke saath --confirm=${CONFIRM} bhi do.`);
    process.exit(1);
  }
  M = await loadApp();
  const conn = await M.dbConnect();
  const dbName = conn.connection.db.databaseName;
  console.log(`\n${COMMIT ? "COMMIT" : "DRY RUN"} — collab PAY IN / PAY OUT sync · Database: ${dbName}`);
  if (COMMIT && EXPECT_DB && dbName !== EXPECT_DB) {
    console.error(`DB "${dbName}" hai, expected "${EXPECT_DB}". Sahi hai toh --expect-db=${dbName} do.`);
    process.exit(1);
  }

  const targets = buildTargets().filter((t) => !ONLY_PHONE || t.phone === ONLY_PHONE);
  console.log(`Sheet: ${targets.length} patients jinke PAY IN / PAY OUT mein kuch hai`);

  const results = [];
  const tot = { payNew: 0, recNew: 0, paidOut: 0, paidIn: 0, adjPay: 0, adjRec: 0, pendPay: 0, pendRec: 0 };
  for (const t of targets) {
    let out;
    try {
      out = await processTarget(t);
    } catch (err) {
      out = { r: { phone: t.phone, name: t.name, rows: t.rows, clinic: "", caseId: "", status: "ERROR", actions: [], review: [], notes: [], errors: [err?.message || String(err)] } };
    }
    const { r, plan } = out;
    if (plan) {
      for (const sp of plan.sides) {
        const isPay = sp.side === "payable";
        if (sp.create) tot[isPay ? "payNew" : "recNew"] += sp.create;
        for (const s of sp.settle) tot[s.kind === "PAID" ? (isPay ? "paidOut" : "paidIn") : isPay ? "adjPay" : "adjRec"] += s.amount;
        if (sp.adjDoc) tot[isPay ? "payNew" : "recNew"] += sp.adjDoc.amount;
      }
      if (t.payable) tot.pendPay += t.payable.pending;
      if (t.receivable) tot.pendRec += t.receivable.pending;
    }
    if (COMMIT && plan && r.actions.length) await applyPlan(t, plan, r);
    results.push(r);
    printResult(r);
  }

  const count = (s) => results.filter((x) => x.status === s).length;
  console.log("\n================ SUMMARY ================");
  for (const s of ["DONE", "WOULD_APPLY", "NO_CHANGE", "REVIEW", "ERROR"]) if (count(s)) console.log(`  ${s.padEnd(12)} ${count(s)}`);
  console.log(`\n  PAID OUT non-cash settle   ${rupee(round2(tot.paidOut))}`);
  console.log(`  PAID IN non-cash settle    ${rupee(round2(tot.paidIn))}`);
  console.log(`  Payable adjustment (kam)   ${rupee(round2(tot.adjPay))}`);
  console.log(`  Receivable adjustment (kam) ${rupee(round2(tot.adjRec))}`);
  console.log(`  Naye payable (P&L se bahar)    ${rupee(round2(tot.payNew))}`);
  console.log(`  Naye receivable (P&L se bahar) ${rupee(round2(tot.recNew))}`);
  console.log(`\n  Sheet ke hisaab se PENDING: clinic ko dena ${rupee(round2(tot.pendPay))} · clinic se lena ${rupee(round2(tot.pendRec))}`);
  console.log("\n  CASH BOOK / account balance pe asar: ₹0 (sab entries non-cash, bina account)");
  console.log("  P&L pe asar: ₹0 (settlements payable/receivable se jude; naye docs excludeFromPnl)");

  const reviewList = results.filter((x) => ["REVIEW", "ERROR"].includes(x.status));
  if (reviewList.length) {
    console.log("\nHAATH SE DEKHNA HAI:");
    for (const x of reviewList) {
      console.log(`  [${x.status}] R${x.rows.join(",R")} ${x.name} (${x.phone})`);
      for (const y of [...x.review, ...x.errors]) console.log(`      - ${y}`);
    }
  }

  const dir = path.join(ROOT_DIR, "scripts", "reports");
  fs.mkdirSync(dir, { recursive: true });
  const stamp = `${COMMIT ? "commit" : "dryrun"}-${Date.now()}`;
  const csvFile = path.join(dir, `payin-payout-sync-${stamp}.csv`);
  const header = ["Rows", "Phone", "Patient", "Clinic", "Case", "Status", "Actions", "Notes", "Review/Errors"];
  fs.writeFileSync(csvFile, [header.map(csvCell).join(","), ...results.map((x) => [x.rows.join(" "), x.phone, x.name, x.clinic, x.caseId, x.status, x.actions.join(" | "), x.notes.join(" | "), [...x.review, ...x.errors].join(" | ")].map(csvCell).join(","))].join("\n"));
  console.log(`\nReport: ${path.relative(ROOT_DIR, csvFile)}`);

  if (COMMIT) {
    try {
      await M.cacheInvalidate("finance", "owner", "patients");
    } catch {
      // ignore
    }
  } else {
    console.log(`\nDRY RUN — kuch nahi likha. Likhne ke liye: --commit --confirm=${CONFIRM}\n`);
  }
}

export const __test = { setModules: (m) => { M = m; }, buildTargets, processTarget };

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
