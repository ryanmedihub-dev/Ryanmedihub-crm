// ---------------------------------------------------------------------------
// scripts/import-salary-nov2026.mjs
//
// Creates one SALARY payable per employee for November 2026, from
// "November_2026_Salaries.xlsx" (sheet "Payroll (01 Nov - 30 Nov)", 336 rows).
// The sheet data is embedded below, so this file is fully self-contained.
//
// HOW EMPLOYEES ARE MATCHED (the sheet has no Mongo _id / branch / phone)
//   1. MANUAL_MATCH override (sheet Employee ID -> employee _id), if you add one
//   2. Employee.employeeId === sheet "Employee ID"   (exact, then zero-padding-tolerant:
//      "RM-00202" ≈ "RM-0202"). Merged duplicates are followed to their survivor.
//      If the CRM name shares no word with the sheet name, the row is held back as
//      NAME MISMATCH (pass --trust-ids to accept those anyway).
//   3. Fallback: exact (case/space-insensitive) name match, only if exactly ONE
//      active, non-merged employee has that name.
//   Anything still unmatched is listed in the dry run. Fix with MANUAL_MATCH, or
//   pass --create-missing to create those employees (branch = DEFAULT_BRANCH).
//
// WHAT GOES INTO EACH PAYABLE
//   payee      : { kind: "EMPLOYEE", refId: <employee _id>, label: <CRM employee name> }
//   purpose    : SALARY, expenseCategory/SubType "Salary"  (same as NewPayableModal)
//   period     : { month: 11, year: 2026 }
//   totalAmount: sheet "To Pay" (Finalized Amount) — rows with 0 are skipped
//   branch     : the employee's own branch in the CRM (DEFAULT_BRANCH if blank)
//   remarks    : paid days + gross / extras / penalties breakdown from the sheet
//
// SAFETY
//   • DRY RUN by default. Nothing is written unless you pass --commit.
//   • Idempotent: skips any employee who already has a non-cancelled SALARY payable
//     for Nov 2026, so re-running is safe.
//   • Every created document carries importBatch: "<BATCH_ID>"; --revert cancels them.
//   • Uses raw collections (no "@/..." alias needed) — so it does its own validation.
//
// USAGE (run from the project root)
//   node --env-file=.env.local scripts/import-salary-nov2026.mjs                 # dry run
//   node --env-file=.env.local scripts/import-salary-nov2026.mjs --commit        # write
//   node --env-file=.env.local scripts/import-salary-nov2026.mjs --revert=<BATCH_ID> --commit
//
//   Extra flags:
//     --create-missing   create employees that could not be matched
//     --trust-ids        accept employeeId matches even when the names look different
//     --verbose          print every row's decision, not just the first few
// ---------------------------------------------------------------------------

import mongoose from "mongoose";
import fs from "node:fs";
import path from "node:path";

// ============================== CONFIG =====================================

const PERIOD = { month: 11, year: 2026 };

// Due date on every payable (the app defaults to "today" when blank).
const DUE_DATE = "2026-12-10";

// Used when the matched employee has no branch, and for --create-missing.
const DEFAULT_BRANCH = "Delhi";

const ACTOR = { name: "System Import", email: "admin@ryanclinic.com", branch: "Delhi" };

const SOURCE_FILE = "November_2026_Salaries.xlsx";

// Resolve problem rows by hand: sheet Employee ID -> CRM employee _id.
// Example: { "RM-0021": "6a8842154f9e38445447996b" }
const MANUAL_MATCH = {
  // Duplicate CRM records share these Employee IDs. Each pick is the record that got
  // the AUGUST 2026 salary (scripts/reports/salary-import-SAL-2026-08-*.json), so the
  // salary history stays on one record.
  "RM-0194": "6a990e6733e2fa93370da70d", // DR Panav Talreja   (other: 691e9d24164751f6ae6a311e)
  "497":     "6a8973aeb669227e5fa567ae", // dinesh             (other: 691e9d24164751f6ae6a310a)
  "592":     "6944f9b69bf2fb764f00e504", // Yakshi             (other: 6aaa56808f55612513e4b68a — dup created by Sep import)
  "1051":    "691e9d24164751f6ae6a30c0", // Jyoti → CRM "Jyoti Gautam" (other: "Jyoti" 6a9ea5c214ceaad1aca7d4c5)
  "1060":    "6a589e385b712bcdd080d964", // Rishab → CRM "Rishabh" (other: "Rishab" 6a9f97aec4427206338c4c86)
  "1063":    "691ea954164751f6ae6a31bf", // Shivam             (other: 6aa2a3e46b2015717aee8587)

  // ── DECIDE THESE TWO YOURSELF, then uncomment ONE line each ──
  // Kannu (1070): Aug salary went to 6a9e9f87…, but the later employee-report update marked it INACTIVE.
  // "1070": "6a9e9f87fb12064ce53f3fcd", // Aug payee, now inactive
  // "1070": "6aa2568e2c3b6945c9cb1359", // the other (newer) record
  //
  // Muskan Sharma (559): Aug salary went to 691e9d24164751f6ae6a30d3 ("Muskan Sharma"), but 559 now
  // resolves to "Muskaan" 6aaa56818f55612513e4b6ac (created by the Sep import) — maybe merged, maybe a different person.
  // "559": "691e9d24164751f6ae6a30d3", // Aug payee
  // "559": "6aaa56818f55612513e4b6ac", // "Muskaan"
};

// Sheet Employee IDs to leave out of this run entirely.
const SKIP_IDS = [];

// Mirrors src/lib/branches.js (ALL_BRANCHES).
const ALL_BRANCHES = [
  "Delhi", "Mumbai", "Hyderabad", "Noida",
  "Patna", "Gujarat", "Kolkata", "Ahmedabad", "Jaipur", "Bengaluru", "Pune",
  "Lucknow", "Chennai", "Jammu", "Kashmir", "Ranchi", "Prayagraj", "Chandigarh",
  "Jalandhar", "Indore", "Bhopal", "Nagpur", "Dehradun",
];

// ============================== DATA =======================================
// From the sheet. name has the "(Inactive)" suffix stripped -> isActive:false.
// toPay = "To Pay" column (= Finalized Amount = Gross Earnings − Penalties − Other Deductions).

const ROWS = [
  {"row": 2, "employeeId": "1", "name": "pradeep kumar", "isActive": true, "department": "accounts", "designation": "accountant", "paidDays": 30, "unpaidDays": 0, "grossWages": 40000.0, "earned": 40000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 40000.0},
  {"row": 3, "employeeId": "RM-0006", "name": "GUDIYA", "isActive": true, "department": "MEDICAL", "designation": "NURSHING", "paidDays": 30, "unpaidDays": 0, "grossWages": 17000.0, "earned": 17000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 17000.0},
  {"row": 4, "employeeId": "RM-0015", "name": "SHABBIR", "isActive": true, "department": "MEDICAL", "designation": "PRP", "paidDays": 30, "unpaidDays": 0, "grossWages": 12000.0, "earned": 12000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 12000.0},
  {"row": 5, "employeeId": "RM-0021", "name": "PRATEEK", "isActive": false, "department": "MEDICAL", "designation": "MEDICAL", "paidDays": 5, "unpaidDays": 25, "grossWages": 17000.0, "earned": 2833.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 2833.33},
  {"row": 6, "employeeId": "RM-0022", "name": "SOYAL", "isActive": false, "department": "MEDICAL", "designation": "Junior Lab Technician", "paidDays": 0, "unpaidDays": 6, "grossWages": 16000.0, "earned": 0.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 0.0},
  {"row": 7, "employeeId": "31", "name": "RAHUL", "isActive": true, "department": "SALES", "designation": "PATIENT CALLING", "paidDays": 30, "unpaidDays": 0, "grossWages": 18000.0, "earned": 18000.0, "extras": 0.0, "penalties": 200.0, "otherDeductions": 0.0, "toPay": 17800.0},
  {"row": 8, "employeeId": "RM-0150", "name": "SUNITA", "isActive": true, "department": "HOUSE KEEPING", "designation": "MAID", "paidDays": 30, "unpaidDays": 0, "grossWages": 16000.0, "earned": 16000.0, "extras": 1600.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 17600.0},
  {"row": 9, "employeeId": "RM-0151", "name": "SHIVAM RAI", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 23, "unpaidDays": 7, "grossWages": 17000.0, "earned": 13033.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13033.33},
  {"row": 10, "employeeId": "RM-0154", "name": "DURGESH GUPTA", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 30, "unpaidDays": 0, "grossWages": 15000.0, "earned": 15000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 15000.0},
  {"row": 11, "employeeId": "RM-0155", "name": "VAASHU", "isActive": true, "department": "MEDICAL", "designation": "IMPLANTER", "paidDays": 29, "unpaidDays": 1, "grossWages": 35000.0, "earned": 33833.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 33833.33},
  {"row": 12, "employeeId": "RM-0156", "name": "AMIT KUMAR", "isActive": true, "department": "MEDICAL", "designation": "IMPLANTER", "paidDays": 23, "unpaidDays": 7, "grossWages": 30000.0, "earned": 23000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 23000.0},
  {"row": 13, "employeeId": "RM-0158", "name": "GUNJAN RAO", "isActive": true, "department": "MEDICAL", "designation": "IMPLANTER", "paidDays": 30, "unpaidDays": 0, "grossWages": 18000.0, "earned": 18000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 18000.0},
  {"row": 14, "employeeId": "RM-0159", "name": "RITIKA", "isActive": true, "department": "MEDICAL", "designation": "IMPLANTER", "paidDays": 30, "unpaidDays": 0, "grossWages": 18000.0, "earned": 18000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 18000.0},
  {"row": 15, "employeeId": "RM-0161", "name": "SUNIL BAIRWA", "isActive": true, "department": "MEDICAL", "designation": "COUNSELLOR", "paidDays": 21, "unpaidDays": 9, "grossWages": 50000.0, "earned": 35000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 35000.0},
  {"row": 16, "employeeId": "RM-0162", "name": "JATIN Jarwal", "isActive": true, "department": "MEDICAL", "designation": "IMPLANTER", "paidDays": 30, "unpaidDays": 0, "grossWages": 30000.0, "earned": 30000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 30000.0},
  {"row": 17, "employeeId": "RM-0164", "name": "Sheetal Bhatiya", "isActive": true, "department": "MEDICAL", "designation": "IMPLANTER", "paidDays": 29, "unpaidDays": 1, "grossWages": 48000.0, "earned": 46400.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 46400.0},
  {"row": 18, "employeeId": "RM-0166", "name": "CHANDAN KUMAR", "isActive": true, "department": "MEDICAL", "designation": "IMPLANTER", "paidDays": 27, "unpaidDays": 3, "grossWages": 25000.0, "earned": 22500.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 22500.0},
  {"row": 19, "employeeId": "RM-0167", "name": "JATIN", "isActive": true, "department": "MEDICAL", "designation": "IMPLANTER", "paidDays": 27, "unpaidDays": 3, "grossWages": 18000.0, "earned": 16200.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 16200.0},
  {"row": 20, "employeeId": "RM-0168", "name": "RAMSHA", "isActive": true, "department": "MEDICAL", "designation": "COUNSELLOR", "paidDays": 30, "unpaidDays": 0, "grossWages": 15000.0, "earned": 15000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 15000.0},
  {"row": 21, "employeeId": "RM-0173", "name": "Sanjay Kumar", "isActive": true, "department": "MEDICAL", "designation": "TECH", "paidDays": 29, "unpaidDays": 1, "grossWages": 80000.0, "earned": 77333.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 77333.33},
  {"row": 22, "employeeId": "RM-0175", "name": "PRITAM", "isActive": true, "department": "MEDICAL", "designation": "IMPLANTER", "paidDays": 28, "unpaidDays": 2, "grossWages": 25000.0, "earned": 23333.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 23333.33},
  {"row": 23, "employeeId": "RM-0182", "name": "KHUSHBOO", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 30, "unpaidDays": 0, "grossWages": 13000.0, "earned": 13000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13000.0},
  {"row": 24, "employeeId": "RM-0186", "name": "SIMRAN", "isActive": true, "department": "MEDICAL", "designation": "IMPLANTER", "paidDays": 30, "unpaidDays": 0, "grossWages": 18000.0, "earned": 18000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 18000.0},
  {"row": 25, "employeeId": "RM-0188", "name": "JYOTI kumari", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 30, "unpaidDays": 0, "grossWages": 11000.0, "earned": 11000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 11000.0},
  {"row": 26, "employeeId": "RM-0191", "name": "SANDHYA YADAV", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 30, "unpaidDays": 0, "grossWages": 13000.0, "earned": 13000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13000.0},
  {"row": 27, "employeeId": "RM-0194", "name": "DR Panav Talreja", "isActive": true, "department": "MEDICAL", "designation": "DOCTOR", "paidDays": 29, "unpaidDays": 1, "grossWages": 90000.0, "earned": 87000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 87000.0},
  {"row": 28, "employeeId": "RM-0196", "name": "Yogesh Gupta", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 30, "unpaidDays": 0, "grossWages": 12000.0, "earned": 12000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 12000.0},
  {"row": 29, "employeeId": "RM-00202", "name": "PRASHIK RAUT", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 30, "unpaidDays": 0, "grossWages": 15000.0, "earned": 15000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 15000.0},
  {"row": 30, "employeeId": "RM-0212", "name": "PANKAJ", "isActive": true, "department": "MEDICAL", "designation": "TECH", "paidDays": 29, "unpaidDays": 1, "grossWages": 90000.0, "earned": 87000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 87000.0},
  {"row": 31, "employeeId": "RM-0221", "name": "REETU", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 29.5, "unpaidDays": 0.5, "grossWages": 15000.0, "earned": 14750.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 14750.0},
  {"row": 32, "employeeId": "RM-0222", "name": "MOHIT SHAH", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 30, "unpaidDays": 0, "grossWages": 30000.0, "earned": 30000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 30000.0},
  {"row": 33, "employeeId": "RM-0223", "name": "YASHIKA", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 27, "unpaidDays": 3, "grossWages": 22000.0, "earned": 19800.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 19800.0},
  {"row": 34, "employeeId": "RM-0226", "name": "POOJA", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 29, "unpaidDays": 1, "grossWages": 15000.0, "earned": 14500.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 14500.0},
  {"row": 35, "employeeId": "RM-0236", "name": "MUMTAJ", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 29, "unpaidDays": 1, "grossWages": 15000.0, "earned": 14500.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 14500.0},
  {"row": 36, "employeeId": "RM-0033", "name": "Shaheen", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 15000.0, "earned": 15000.0, "extras": 0.0, "penalties": 100.0, "otherDeductions": 0.0, "toPay": 14900.0},
  {"row": 37, "employeeId": "RM-0037", "name": "Harshita Rai", "isActive": false, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 15000.0, "earned": 15000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 15000.0},
  {"row": 38, "employeeId": "RM-0044", "name": "Sunita", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 16500.0, "earned": 16500.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 16500.0},
  {"row": 39, "employeeId": "RM-0045", "name": "Tanu Thakur", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 16500.0, "earned": 16500.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 16500.0},
  {"row": 40, "employeeId": "RM-0076", "name": "Anjali Kumari Gudiya", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 17700.0, "earned": 17700.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 17700.0},
  {"row": 41, "employeeId": "RM-0098", "name": "Aachal Chaturvedi", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 29, "unpaidDays": 1, "grossWages": 15000.0, "earned": 14500.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 14500.0},
  {"row": 42, "employeeId": "RM-0099", "name": "ANAM", "isActive": true, "department": "SALES", "designation": "TEAM LEADER", "paidDays": 30, "unpaidDays": 0, "grossWages": 20000.0, "earned": 20000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 20000.0},
  {"row": 43, "employeeId": "RM-0119", "name": "Nikita Nikki", "isActive": true, "department": "SALES", "designation": "TEAM LEADER", "paidDays": 30, "unpaidDays": 0, "grossWages": 20000.0, "earned": 20000.0, "extras": 0.0, "penalties": 800.0, "otherDeductions": 0.0, "toPay": 19200.0},
  {"row": 44, "employeeId": "RM-0120", "name": "Nikita Yadav", "isActive": true, "department": "SALES", "designation": "TEAM LEADER", "paidDays": 30, "unpaidDays": 0, "grossWages": 20000.0, "earned": 20000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 20000.0},
  {"row": 45, "employeeId": "RM-0122", "name": "KHUSHI", "isActive": true, "department": "SALES", "designation": "CUSTOMER SUPPORT", "paidDays": 30, "unpaidDays": 0, "grossWages": 20000.0, "earned": 20000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 20000.0},
  {"row": 46, "employeeId": "RM-0126", "name": "Sushma", "isActive": true, "department": "SALES", "designation": "AFTER SERVICE", "paidDays": 30, "unpaidDays": 0, "grossWages": 15000.0, "earned": 15000.0, "extras": 250.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 15250.0},
  {"row": 47, "employeeId": "RM-0134", "name": "Himanshi", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 15000.0, "earned": 15000.0, "extras": 0.0, "penalties": 100.0, "otherDeductions": 0.0, "toPay": 14900.0},
  {"row": 48, "employeeId": "RM-0138", "name": "Anjali singh", "isActive": true, "department": "SALES", "designation": "TEAM LEADER", "paidDays": 30, "unpaidDays": 0, "grossWages": 20000.0, "earned": 20000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 20000.0},
  {"row": 49, "employeeId": "RM-0141", "name": "Tulsi", "isActive": true, "department": "HR", "designation": "HR Executive", "paidDays": 28.5, "unpaidDays": 1.5, "grossWages": 18000.0, "earned": 17100.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 17100.0},
  {"row": 50, "employeeId": "RM-0144", "name": "Vipin Singh", "isActive": true, "department": "MARKETING", "designation": "DIGITAL MARKETER", "paidDays": 30, "unpaidDays": 0, "grossWages": 28500.0, "earned": 28500.0, "extras": 0.0, "penalties": 200.0, "otherDeductions": 0.0, "toPay": 28300.0},
  {"row": 51, "employeeId": "RM-0145", "name": "Shubham Chitransh", "isActive": true, "department": "HR", "designation": "Sr HR Generalist", "paidDays": 30, "unpaidDays": 0, "grossWages": 35000.0, "earned": 35000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 35000.0},
  {"row": 52, "employeeId": "263", "name": "BABITA", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 30, "unpaidDays": 0, "grossWages": 15000.0, "earned": 15000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 15000.0},
  {"row": 53, "employeeId": "264", "name": "RAVI KUSHWAHA", "isActive": true, "department": "MEDICAL", "designation": "IMPLANTER", "paidDays": 30, "unpaidDays": 0, "grossWages": 15000.0, "earned": 15000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 15000.0},
  {"row": 54, "employeeId": "268", "name": "RAJIV SINGH", "isActive": true, "department": "MEDICAL", "designation": "manager", "paidDays": 22, "unpaidDays": 8, "grossWages": 15000.0, "earned": 11000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 11000.0},
  {"row": 55, "employeeId": "269", "name": "ANJALI CHOUDHARY", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 23, "unpaidDays": 7, "grossWages": 15000.0, "earned": 11500.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 11500.0},
  {"row": 56, "employeeId": "270", "name": "KIRAN", "isActive": true, "department": "MEDICAL", "designation": "NURSHING", "paidDays": 30, "unpaidDays": 0, "grossWages": 16000.0, "earned": 16000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 16000.0},
  {"row": 57, "employeeId": "275", "name": "LUCKY", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 15000.0, "earned": 15000.0, "extras": 0.0, "penalties": 200.0, "otherDeductions": 0.0, "toPay": 14800.0},
  {"row": 58, "employeeId": "290", "name": "BEAUTY CHAUDHARY", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 13, "unpaidDays": 17, "grossWages": 15000.0, "earned": 6500.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 6500.0},
  {"row": 59, "employeeId": "305", "name": "SACHIN KUMAR", "isActive": true, "department": "MARKETING", "designation": "FULL STACK DEVELOPER", "paidDays": 30, "unpaidDays": 0, "grossWages": 20000.0, "earned": 20000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 20000.0},
  {"row": 60, "employeeId": "308", "name": "POONAM", "isActive": true, "department": "HOUSE KEEPING", "designation": "MAID", "paidDays": 30, "unpaidDays": 0, "grossWages": 13000.0, "earned": 13000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13000.0},
  {"row": 61, "employeeId": "321", "name": "KAVITA BORA", "isActive": true, "department": "MEDICAL", "designation": "CLINIC MANAGER", "paidDays": 30, "unpaidDays": 0, "grossWages": 20000.0, "earned": 20000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 20000.0},
  {"row": 62, "employeeId": "342", "name": "PAWAN SHARMA", "isActive": true, "department": "MEDICAL", "designation": "SR LAB TECHNICIAN", "paidDays": 30, "unpaidDays": 0, "grossWages": 34500.0, "earned": 34500.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 34500.0},
  {"row": 63, "employeeId": "345", "name": "RAHUL VASHISHTA", "isActive": true, "department": "MANAGEMENT", "designation": "CEO", "paidDays": 30, "unpaidDays": 0, "grossWages": 85000.0, "earned": 85000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 85000.0},
  {"row": 64, "employeeId": "364", "name": "JANVI GUPTA", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 28, "unpaidDays": 2, "grossWages": 16000.0, "earned": 14933.33, "extras": 0.0, "penalties": 300.0, "otherDeductions": 0.0, "toPay": 14633.33},
  {"row": 65, "employeeId": "373", "name": "ANJALI MATHUR", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 13000.0, "earned": 13000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13000.0},
  {"row": 66, "employeeId": "396", "name": "YASHVINDER SINGH", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 30, "unpaidDays": 0, "grossWages": 12000.0, "earned": 12000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 12000.0},
  {"row": 67, "employeeId": "409", "name": "RAJIV KUMAR SINGH", "isActive": true, "department": "SALES", "designation": "COUNSELLOR", "paidDays": 30, "unpaidDays": 0, "grossWages": 18000.0, "earned": 18000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 18000.0},
  {"row": 68, "employeeId": "432", "name": "RINKI YADAV", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 16000.0, "earned": 16000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 16000.0},
  {"row": 69, "employeeId": "442", "name": "RAVI KUMAR", "isActive": false, "department": "MEDICAL", "designation": "IMPLANTER", "paidDays": 16, "unpaidDays": 14, "grossWages": 35000.0, "earned": 18666.67, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 18666.67},
  {"row": 70, "employeeId": "484", "name": "Adarsh Mathur", "isActive": true, "department": "HOUSE KEEPING", "designation": "OFFICE BOY", "paidDays": 30, "unpaidDays": 0, "grossWages": 15000.0, "earned": 15000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 15000.0},
  {"row": 71, "employeeId": "485", "name": "Dr Mansi", "isActive": true, "department": "MEDICAL", "designation": "DOCTOR", "paidDays": 26, "unpaidDays": 4, "grossWages": 25000.0, "earned": 21666.67, "extras": 0.0, "penalties": 700.0, "otherDeductions": 0.0, "toPay": 20966.67},
  {"row": 72, "employeeId": "497", "name": "dinesh", "isActive": false, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 6, "unpaidDays": 0, "grossWages": 15000.0, "earned": 3000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 3000.0},
  {"row": 73, "employeeId": "498", "name": "Sourabh Kumar", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 30, "unpaidDays": 0, "grossWages": 15000.0, "earned": 15000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 15000.0},
  {"row": 74, "employeeId": "509", "name": "Dr Pranendra Singh", "isActive": true, "department": "MEDICAL", "designation": "DOCTOR", "paidDays": 30, "unpaidDays": 0, "grossWages": 130000.0, "earned": 130000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 130000.0},
  {"row": 75, "employeeId": "512", "name": "Sheetal Rathour", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 13000.0, "earned": 13000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13000.0},
  {"row": 76, "employeeId": "515", "name": "Sant Vijiy", "isActive": true, "department": "MEDICAL", "designation": "MEDICINE", "paidDays": 30, "unpaidDays": 0, "grossWages": 21000.0, "earned": 21000.0, "extras": 0.0, "penalties": 300.0, "otherDeductions": 0.0, "toPay": 20700.0},
  {"row": 77, "employeeId": "547", "name": "Farheen Ansari", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 27, "unpaidDays": 3, "grossWages": 17000.0, "earned": 15300.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 15300.0},
  {"row": 78, "employeeId": "559", "name": "Muskan Sharma", "isActive": true, "department": "SALES", "designation": "TEAM LEADER", "paidDays": 26, "unpaidDays": 4, "grossWages": 20000.0, "earned": 17333.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 17333.33},
  {"row": 79, "employeeId": "571", "name": "Priyanka Shaw", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 30, "unpaidDays": 0, "grossWages": 15000.0, "earned": 15000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 15000.0},
  {"row": 80, "employeeId": "583", "name": "Palak Singh", "isActive": true, "department": "HR", "designation": "RECEPTIONIST", "paidDays": 29, "unpaidDays": 1, "grossWages": 15000.0, "earned": 14500.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 14500.0},
  {"row": 81, "employeeId": "584", "name": "Shama Nilofar", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 28.5, "unpaidDays": 1.5, "grossWages": 17500.0, "earned": 16625.0, "extras": 0.0, "penalties": 200.0, "otherDeductions": 0.0, "toPay": 16425.0},
  {"row": 82, "employeeId": "592", "name": "Yakshi", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 29.5, "unpaidDays": 0.5, "grossWages": 15000.0, "earned": 14750.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 14750.0},
  {"row": 83, "employeeId": "597", "name": "Khushi Jindhad", "isActive": true, "department": "MEDICAL", "designation": "RECEPTIONIST", "paidDays": 30, "unpaidDays": 0, "grossWages": 16000.0, "earned": 16000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 16000.0},
  {"row": 84, "employeeId": "598", "name": "Md Sarfaraz", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 30, "unpaidDays": 0, "grossWages": 10000.0, "earned": 10000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 10000.0},
  {"row": 85, "employeeId": "599", "name": "Purnima Singh", "isActive": false, "department": "MEDICAL", "designation": "RECEPTIONIST", "paidDays": 3, "unpaidDays": 17, "grossWages": 16000.0, "earned": 1600.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 1600.0},
  {"row": 86, "employeeId": "601", "name": "Ravina Adhikari", "isActive": true, "department": "MEDICAL", "designation": "COUNSELLOR", "paidDays": 13, "unpaidDays": 17, "grossWages": 17000.0, "earned": 7366.67, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 7366.67},
  {"row": 87, "employeeId": "605", "name": "Amaan Mirza", "isActive": true, "department": "MEDICAL", "designation": "IMPLANTER", "paidDays": 29, "unpaidDays": 1, "grossWages": 35000.0, "earned": 33833.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 33833.33},
  {"row": 88, "employeeId": "610", "name": "Kamal Bairwa", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 15, "unpaidDays": 15, "grossWages": 10000.0, "earned": 5000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 5000.0},
  {"row": 89, "employeeId": "611", "name": "Manmohan Bairwa", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 23, "unpaidDays": 7, "grossWages": 10000.0, "earned": 7666.67, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 7666.67},
  {"row": 90, "employeeId": "615", "name": "Sufiyan", "isActive": true, "department": "SALES", "designation": "BDM", "paidDays": 30, "unpaidDays": 0, "grossWages": 25000.0, "earned": 25000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 25000.0},
  {"row": 91, "employeeId": "618", "name": "pushpa", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 24, "unpaidDays": 6, "grossWages": 20000.0, "earned": 16000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 16000.0},
  {"row": 92, "employeeId": "619", "name": "Sneha", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 30, "unpaidDays": 0, "grossWages": 20000.0, "earned": 20000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 20000.0},
  {"row": 93, "employeeId": "621", "name": "Himanshi Kaushik", "isActive": true, "department": "MEDICAL", "designation": "RECEPTIONIST", "paidDays": 28, "unpaidDays": 2, "grossWages": 15000.0, "earned": 14000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 14000.0},
  {"row": 94, "employeeId": "650", "name": "Himanshi Chouhan", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 10.5, "unpaidDays": 19.5, "grossWages": 15000.0, "earned": 5250.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 5250.0},
  {"row": 95, "employeeId": "661", "name": "Aachal Kanaujiya", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 30, "unpaidDays": 0, "grossWages": 11000.0, "earned": 11000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 11000.0},
  {"row": 96, "employeeId": "664", "name": "Abhijeet Kumar Mandal", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 11, "unpaidDays": 19, "grossWages": 12000.0, "earned": 4400.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 4400.0},
  {"row": 97, "employeeId": "671", "name": "Ankit Gaur", "isActive": true, "department": "SALES", "designation": "Trainer", "paidDays": 23, "unpaidDays": 7, "grossWages": 16000.0, "earned": 12266.67, "extras": 0.0, "penalties": 200.0, "otherDeductions": 0.0, "toPay": 12066.67},
  {"row": 98, "employeeId": "672", "name": "Mansi Gupta", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 15000.0, "earned": 15000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 15000.0},
  {"row": 99, "employeeId": "675", "name": "Suhail", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 0.5, "unpaidDays": 29.5, "grossWages": 10000.0, "earned": 166.67, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 166.67},
  {"row": 100, "employeeId": "679", "name": "Ayushi", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 27, "unpaidDays": 3, "grossWages": 15000.0, "earned": 13500.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13500.0},
  {"row": 101, "employeeId": "683", "name": "Aisha", "isActive": true, "department": "HR", "designation": "HR RECRUITER", "paidDays": 11, "unpaidDays": 19, "grossWages": 15000.0, "earned": 5500.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 5500.0},
  {"row": 102, "employeeId": "692", "name": "Dr Ashalata Roy", "isActive": true, "department": "MEDICAL", "designation": "MDS", "paidDays": 26, "unpaidDays": 4, "grossWages": 60000.0, "earned": 52000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 52000.0},
  {"row": 103, "employeeId": "696", "name": "Lavanya Thapa", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 26, "unpaidDays": 4, "grossWages": 12000.0, "earned": 10400.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 10400.0},
  {"row": 104, "employeeId": "699", "name": "Arman Malik", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 14000.0, "earned": 14000.0, "extras": 0.0, "penalties": 200.0, "otherDeductions": 0.0, "toPay": 13800.0},
  {"row": 105, "employeeId": "701", "name": "Nikhil Arora", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 28, "unpaidDays": 2, "grossWages": 13000.0, "earned": 12133.33, "extras": 0.0, "penalties": 200.0, "otherDeductions": 0.0, "toPay": 11933.33},
  {"row": 106, "employeeId": "702", "name": "Simranjeet Kaur", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 16000.0, "earned": 16000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 16000.0},
  {"row": 107, "employeeId": "703", "name": "Manmeet Singh", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 15000.0, "earned": 15000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 15000.0},
  {"row": 108, "employeeId": "705", "name": "Pushkar Chaudhary", "isActive": true, "department": "MEDICAL", "designation": "IMPLANTER", "paidDays": 22, "unpaidDays": 8, "grossWages": 18000.0, "earned": 13200.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13200.0},
  {"row": 109, "employeeId": "714", "name": "NITIN", "isActive": false, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 1, "unpaidDays": 19, "grossWages": 12500.0, "earned": 416.67, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 416.67},
  {"row": 110, "employeeId": "716", "name": "Mukesh Kushwaha", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 27, "unpaidDays": 3, "grossWages": 12000.0, "earned": 10800.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 10800.0},
  {"row": 111, "employeeId": "718", "name": "Rajina Tamang", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 29, "unpaidDays": 1, "grossWages": 15500.0, "earned": 14983.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 14983.33},
  {"row": 112, "employeeId": "726", "name": "Marzia Halim", "isActive": true, "department": "MEDICAL", "designation": "Executive Consultant", "paidDays": 26, "unpaidDays": 4, "grossWages": 35000.0, "earned": 30333.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 30333.33},
  {"row": 113, "employeeId": "728", "name": "Zohra Halim", "isActive": true, "department": "MEDICAL", "designation": "Executive Consultant", "paidDays": 26, "unpaidDays": 4, "grossWages": 30000.0, "earned": 26000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 26000.0},
  {"row": 114, "employeeId": "732", "name": "Ashu", "isActive": true, "department": "SALES", "designation": "TEAM LEADER", "paidDays": 30, "unpaidDays": 0, "grossWages": 30000.0, "earned": 30000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 30000.0},
  {"row": 115, "employeeId": "734", "name": "Mansi Rai", "isActive": true, "department": "MEDICAL", "designation": "RECEPTIONIST", "paidDays": 25, "unpaidDays": 5, "grossWages": 16000.0, "earned": 13333.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13333.33},
  {"row": 116, "employeeId": "740", "name": "Harsh Kumar", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 13500.0, "earned": 13500.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13500.0},
  {"row": 117, "employeeId": "746", "name": "Salman Toto", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 19, "unpaidDays": 11, "grossWages": 15000.0, "earned": 9500.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 9500.0},
  {"row": 118, "employeeId": "761", "name": "Pramod", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 30, "unpaidDays": 0, "grossWages": 10000.0, "earned": 10000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 10000.0},
  {"row": 119, "employeeId": "772", "name": "Aafzal Ahmed", "isActive": true, "department": "MEDICAL", "designation": "MEDICINE", "paidDays": 30, "unpaidDays": 0, "grossWages": 18000.0, "earned": 18000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 18000.0},
  {"row": 120, "employeeId": "774", "name": "Hangama Sayedy", "isActive": true, "department": "MEDICAL", "designation": "COUNSELLOR", "paidDays": 30, "unpaidDays": 0, "grossWages": 30000.0, "earned": 30000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 30000.0},
  {"row": 121, "employeeId": "796", "name": "MD Shajad", "isActive": true, "department": "HOUSE KEEPING", "designation": "OFFICE BOY", "paidDays": 29.5, "unpaidDays": 0.5, "grossWages": 17000.0, "earned": 16716.67, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 16716.67},
  {"row": 122, "employeeId": "797", "name": "Preeti gyadi", "isActive": true, "department": "MEDICAL", "designation": "NURSHING", "paidDays": 0, "unpaidDays": 30, "grossWages": 15500.0, "earned": 0.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 0.0},
  {"row": 123, "employeeId": "802", "name": "Aditya Maurya", "isActive": true, "department": "MEDICAL", "designation": "COUNSELLOR", "paidDays": 29, "unpaidDays": 1, "grossWages": 25000.0, "earned": 24166.67, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 24166.67},
  {"row": 124, "employeeId": "809", "name": "Simran Kaur", "isActive": true, "department": "HR", "designation": "HR RECRUITER", "paidDays": 28.5, "unpaidDays": 1.5, "grossWages": 15000.0, "earned": 14250.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 14250.0},
  {"row": 125, "employeeId": "814", "name": "Meenu", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 29.5, "unpaidDays": 0.5, "grossWages": 15000.0, "earned": 14750.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 14750.0},
  {"row": 126, "employeeId": "821", "name": "KISHMI", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 0, "unpaidDays": 30, "grossWages": 15500.0, "earned": 0.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 0.0},
  {"row": 127, "employeeId": "831", "name": "Kiran Sharma", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 1.5, "unpaidDays": 28.5, "grossWages": 13000.0, "earned": 650.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 650.0},
  {"row": 128, "employeeId": "842", "name": "Jyoti Kumari", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 16, "unpaidDays": 14, "grossWages": 12500.0, "earned": 6666.67, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 6666.67},
  {"row": 129, "employeeId": "843", "name": "Bindu Kumari", "isActive": false, "department": "SALES", "designation": "TELECALLER", "paidDays": 9, "unpaidDays": 7, "grossWages": 12500.0, "earned": 3750.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 3750.0},
  {"row": 130, "employeeId": "845", "name": "Sudhanshu Sharma", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 15000.0, "earned": 15000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 15000.0},
  {"row": 131, "employeeId": "850", "name": "Harsha", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 12, "unpaidDays": 18, "grossWages": 13000.0, "earned": 5200.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 5200.0},
  {"row": 132, "employeeId": "863", "name": "Bhoomika Mehta", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 28, "unpaidDays": 2, "grossWages": 14000.0, "earned": 13066.67, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13066.67},
  {"row": 133, "employeeId": "864", "name": "Nandni", "isActive": true, "department": "MARKETING", "designation": "SEO Executive", "paidDays": 29, "unpaidDays": 1, "grossWages": 18000.0, "earned": 17400.0, "extras": 0.0, "penalties": 100.0, "otherDeductions": 0.0, "toPay": 17300.0},
  {"row": 134, "employeeId": "865", "name": "Pankaj Jarwal", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 30, "unpaidDays": 0, "grossWages": 10000.0, "earned": 10000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 10000.0},
  {"row": 135, "employeeId": "874", "name": "Dr Ashi Gautam", "isActive": true, "department": "MEDICAL", "designation": "BDS Doctor", "paidDays": 22, "unpaidDays": 8, "grossWages": 17000.0, "earned": 12466.67, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 12466.67},
  {"row": 136, "employeeId": "882", "name": "Sharifa Haqbin", "isActive": true, "department": "MEDICAL", "designation": "Executive Consultant", "paidDays": 28, "unpaidDays": 2, "grossWages": 15000.0, "earned": 14000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 14000.0},
  {"row": 137, "employeeId": "883", "name": "Samad Saifi", "isActive": true, "department": "MEDICAL", "designation": "IMPLANTER", "paidDays": 25, "unpaidDays": 5, "grossWages": 18000.0, "earned": 15000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 15000.0},
  {"row": 138, "employeeId": "892", "name": "Bhumi Shresth", "isActive": true, "department": "MEDICAL", "designation": "RECEPTIONIST", "paidDays": 30, "unpaidDays": 0, "grossWages": 14000.0, "earned": 14000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 14000.0},
  {"row": 139, "employeeId": "905", "name": "Surbhi Joshi", "isActive": false, "department": "MARKETING", "designation": "DIGITAL MARKETER", "paidDays": 13, "unpaidDays": 3, "grossWages": 15000.0, "earned": 6500.0, "extras": 0.0, "penalties": 100.0, "otherDeductions": 0.0, "toPay": 6400.0},
  {"row": 140, "employeeId": "910", "name": "Arjun", "isActive": true, "department": "HOUSE KEEPING", "designation": "FIELD BOY", "paidDays": 30, "unpaidDays": 0, "grossWages": 13000.0, "earned": 13000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13000.0},
  {"row": 141, "employeeId": "916", "name": "Lalbabu Kumar", "isActive": true, "department": "SALES", "designation": "MIS Executive", "paidDays": 26, "unpaidDays": 4, "grossWages": 15000.0, "earned": 13000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13000.0},
  {"row": 142, "employeeId": "921", "name": "Lovely", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 14000.0, "earned": 14000.0, "extras": 0.0, "penalties": 100.0, "otherDeductions": 0.0, "toPay": 13900.0},
  {"row": 143, "employeeId": "922", "name": "Nancy Pateriaya", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 28, "unpaidDays": 2, "grossWages": 14000.0, "earned": 13066.67, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13066.67},
  {"row": 144, "employeeId": "926", "name": "Priya Kumari", "isActive": true, "department": "HR", "designation": "HR RECRUITER", "paidDays": 30, "unpaidDays": 0, "grossWages": 15000.0, "earned": 15000.0, "extras": 0.0, "penalties": 100.0, "otherDeductions": 0.0, "toPay": 14900.0},
  {"row": 145, "employeeId": "929", "name": "Jyoti", "isActive": true, "department": "HOUSE KEEPING", "designation": "HOUSE KEEPING", "paidDays": 0, "unpaidDays": 30, "grossWages": 12000.0, "earned": 0.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 0.0},
  {"row": 146, "employeeId": "935", "name": "Nisha Rajput", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 14500.0, "earned": 14500.0, "extras": 0.0, "penalties": 100.0, "otherDeductions": 0.0, "toPay": 14400.0},
  {"row": 147, "employeeId": "949", "name": "Khushboo", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 12000.0, "earned": 12000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 12000.0},
  {"row": 148, "employeeId": "951", "name": "Komal Lodhi", "isActive": true, "department": "MEDICAL", "designation": "COUNSELLOR", "paidDays": 30, "unpaidDays": 0, "grossWages": 13000.0, "earned": 13000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13000.0},
  {"row": 149, "employeeId": "952", "name": "Bhoomi Kumari Chaurasia", "isActive": true, "department": "MEDICAL", "designation": "COUNSELLOR", "paidDays": 29, "unpaidDays": 1, "grossWages": 10000.0, "earned": 9666.67, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 9666.67},
  {"row": 150, "employeeId": "953", "name": "Ravi", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 2.5, "unpaidDays": 27.5, "grossWages": 12000.0, "earned": 1000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 1000.0},
  {"row": 151, "employeeId": "964", "name": "Bharat Goswami", "isActive": true, "department": "SALES", "designation": "Assistant general manager (Operation & Sales)", "paidDays": 30, "unpaidDays": 0, "grossWages": 130000.0, "earned": 130000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 130000.0},
  {"row": 152, "employeeId": "965", "name": "Sushant Choudhary", "isActive": true, "department": "SALES", "designation": "Director", "paidDays": 30, "unpaidDays": 0, "grossWages": 130000.0, "earned": 130000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 130000.0},
  {"row": 153, "employeeId": "969", "name": "Deepak", "isActive": true, "department": "SALES", "designation": "MIS Executive", "paidDays": 30, "unpaidDays": 0, "grossWages": 18500.0, "earned": 18500.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 18500.0},
  {"row": 154, "employeeId": "973", "name": "Preeti Ajney", "isActive": true, "department": "RECEPTIONIST", "designation": "RECEPTIONIST", "paidDays": 29, "unpaidDays": 1, "grossWages": 18000.0, "earned": 17400.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 17400.0},
  {"row": 155, "employeeId": "983", "name": "Aman Patwal", "isActive": true, "department": "MARKETING", "designation": "FULL STACK DEVELOPER", "paidDays": 30, "unpaidDays": 0, "grossWages": 25000.0, "earned": 25000.0, "extras": 0.0, "penalties": 300.0, "otherDeductions": 0.0, "toPay": 24700.0},
  {"row": 156, "employeeId": "984", "name": "Anuruddh pratap patel", "isActive": false, "department": "MEDICAL", "designation": "COUNSELLOR", "paidDays": 17, "unpaidDays": 13, "grossWages": 16500.0, "earned": 9350.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 9350.0},
  {"row": 157, "employeeId": "990", "name": "Khuwish", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 28, "unpaidDays": 2, "grossWages": 12000.0, "earned": 11200.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 11200.0},
  {"row": 158, "employeeId": "991", "name": "Mohammad Nadeem", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 30, "unpaidDays": 0, "grossWages": 12000.0, "earned": 12000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 12000.0},
  {"row": 159, "employeeId": "994", "name": "Sonali Kumari", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 28, "unpaidDays": 2, "grossWages": 11000.0, "earned": 10266.67, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 10266.67},
  {"row": 160, "employeeId": "995", "name": "Mukund Kumar", "isActive": true, "department": "MEDICAL", "designation": "Clinic Process", "paidDays": 29, "unpaidDays": 1, "grossWages": 18000.0, "earned": 17400.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 17400.0},
  {"row": 161, "employeeId": "997", "name": "Manisha", "isActive": false, "department": "SALES", "designation": "TELECALLER", "paidDays": 18, "unpaidDays": 2, "grossWages": 13500.0, "earned": 8100.0, "extras": 0.0, "penalties": 100.0, "otherDeductions": 0.0, "toPay": 8000.0},
  {"row": 162, "employeeId": "998", "name": "Anuj", "isActive": false, "department": "SALES", "designation": "TELECALLER", "paidDays": 26, "unpaidDays": 4, "grossWages": 13000.0, "earned": 11266.67, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 11266.67},
  {"row": 163, "employeeId": "1006", "name": "Rashi", "isActive": false, "department": "SALES", "designation": "TELECALLER", "paidDays": 7, "unpaidDays": 9, "grossWages": 13000.0, "earned": 3033.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 3033.33},
  {"row": 164, "employeeId": "1014", "name": "Abhishek", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 13000.0, "earned": 13000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13000.0},
  {"row": 165, "employeeId": "1015", "name": "Kashish Waris", "isActive": false, "department": "SALES", "designation": "TELECALLER", "paidDays": 8.5, "unpaidDays": 7.5, "grossWages": 13000.0, "earned": 3683.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 3683.33},
  {"row": 166, "employeeId": "1016", "name": "Manisha Negi", "isActive": true, "department": "SALES", "designation": "SALES MANAGER", "paidDays": 30, "unpaidDays": 0, "grossWages": 40000.0, "earned": 40000.0, "extras": 0.0, "penalties": 500.0, "otherDeductions": 0.0, "toPay": 39500.0},
  {"row": 167, "employeeId": "1023", "name": "Mohd Kaif", "isActive": true, "department": "SALES", "designation": "AFTER SERVICE", "paidDays": 30, "unpaidDays": 0, "grossWages": 13000.0, "earned": 13000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13000.0},
  {"row": 168, "employeeId": "1024", "name": "Dhruv Nirmal", "isActive": true, "department": "MEDICAL", "designation": "COUNSELLOR", "paidDays": 24.5, "unpaidDays": 5.5, "grossWages": 12000.0, "earned": 9800.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 9800.0},
  {"row": 169, "employeeId": "1028", "name": "Tannushri", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 27.5, "unpaidDays": 2.5, "grossWages": 13000.0, "earned": 11916.67, "extras": 0.0, "penalties": 100.0, "otherDeductions": 0.0, "toPay": 11816.67},
  {"row": 170, "employeeId": "1029", "name": "Yogesh Desorey", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 17, "unpaidDays": 13, "grossWages": 12000.0, "earned": 6800.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 6800.0},
  {"row": 171, "employeeId": "1030", "name": "Arslan Khan", "isActive": true, "department": "MEDICAL", "designation": "Junior Lab Technician", "paidDays": 30, "unpaidDays": 0, "grossWages": 16000.0, "earned": 16000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 16000.0},
  {"row": 172, "employeeId": "1031", "name": "Dayashankar", "isActive": false, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 12, "unpaidDays": 18, "grossWages": 15000.0, "earned": 6000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 6000.0},
  {"row": 173, "employeeId": "1034", "name": "Dr Yashu Singh", "isActive": true, "department": "MEDICAL", "designation": "Centre Head", "paidDays": 29, "unpaidDays": 1, "grossWages": 80000.0, "earned": 77333.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 77333.33},
  {"row": 174, "employeeId": "1035", "name": "Aadil", "isActive": true, "department": "SALES", "designation": "MIS Executive", "paidDays": 25.5, "unpaidDays": 4.5, "grossWages": 14000.0, "earned": 11900.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 11900.0},
  {"row": 175, "employeeId": "1037", "name": "Krishna", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 13500.0, "earned": 13500.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13500.0},
  {"row": 176, "employeeId": "1040", "name": "Vipul Rao", "isActive": true, "department": "MEDICAL", "designation": "IMPLANTER", "paidDays": 1, "unpaidDays": 29, "grossWages": 32000.0, "earned": 1066.67, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 1066.67},
  {"row": 177, "employeeId": "1049", "name": "ASFIYA TAJANNUM", "isActive": true, "department": "MEDICAL", "designation": "RECEPTIONIST", "paidDays": 30, "unpaidDays": 0, "grossWages": 15000.0, "earned": 15000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 15000.0},
  {"row": 178, "employeeId": "1051", "name": "Jyoti", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 28.5, "unpaidDays": 1.5, "grossWages": 13000.0, "earned": 12350.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 12350.0},
  {"row": 179, "employeeId": "1052", "name": "Hemant", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 23, "unpaidDays": 7, "grossWages": 13500.0, "earned": 10350.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 10350.0},
  {"row": 180, "employeeId": "1053", "name": "Prachi Kumari", "isActive": false, "department": "SALES", "designation": "TELECALLER", "paidDays": 14.5, "unpaidDays": 12.5, "grossWages": 13000.0, "earned": 6283.33, "extras": 0.0, "penalties": 200.0, "otherDeductions": 0.0, "toPay": 6083.33},
  {"row": 181, "employeeId": "1054", "name": "Naziya", "isActive": true, "department": "HR", "designation": "HR RECRUITER", "paidDays": 29.5, "unpaidDays": 0.5, "grossWages": 13000.0, "earned": 12783.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 12783.33},
  {"row": 182, "employeeId": "1055", "name": "Farhin Gul", "isActive": false, "department": "HR", "designation": "HR RECRUITER", "paidDays": 8, "unpaidDays": 8, "grossWages": 13000.0, "earned": 3466.67, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 3466.67},
  {"row": 183, "employeeId": "1056", "name": "Shubham Kumar", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 30, "unpaidDays": 0, "grossWages": 12000.0, "earned": 12000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 12000.0},
  {"row": 184, "employeeId": "1057", "name": "Monika Verma", "isActive": true, "department": "MANAGEMENT", "designation": "Medical Director", "paidDays": 30, "unpaidDays": 0, "grossWages": 30000.0, "earned": 30000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 30000.0},
  {"row": 185, "employeeId": "1060", "name": "Rishab", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 28.5, "unpaidDays": 1.5, "grossWages": 13500.0, "earned": 12825.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 12825.0},
  {"row": 186, "employeeId": "1061", "name": "Shalu Rathore", "isActive": true, "department": "accounts", "designation": "accountant", "paidDays": 30, "unpaidDays": 0, "grossWages": 38000.0, "earned": 38000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 38000.0},
  {"row": 187, "employeeId": "1062", "name": "Rahmatullah Nikbeen", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 29.5, "unpaidDays": 0.5, "grossWages": 21000.0, "earned": 20650.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 20650.0},
  {"row": 188, "employeeId": "1063", "name": "Shivam", "isActive": false, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 13500.0, "earned": 13500.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13500.0},
  {"row": 189, "employeeId": "1064", "name": "Veenit Kumar", "isActive": false, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 13000.0, "earned": 13000.0, "extras": 0.0, "penalties": 100.0, "otherDeductions": 0.0, "toPay": 12900.0},
  {"row": 190, "employeeId": "1066", "name": "Tannnu Nirwan", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 29, "unpaidDays": 1, "grossWages": 13000.0, "earned": 12566.67, "extras": 0.0, "penalties": 100.0, "otherDeductions": 0.0, "toPay": 12466.67},
  {"row": 191, "employeeId": "1069", "name": "Shahalam", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 14, "unpaidDays": 16, "grossWages": 12000.0, "earned": 5600.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 5600.0},
  {"row": 192, "employeeId": "1070", "name": "Kannu", "isActive": true, "department": "HR", "designation": "HR RECRUITER", "paidDays": 28.5, "unpaidDays": 1.5, "grossWages": 8000.0, "earned": 7600.0, "extras": 0.0, "penalties": 100.0, "otherDeductions": 0.0, "toPay": 7500.0},
  {"row": 193, "employeeId": "1071", "name": "Chirag Suri", "isActive": true, "department": "SALES", "designation": "SALES MANAGER", "paidDays": 29.5, "unpaidDays": 0.5, "grossWages": 50000.0, "earned": 49166.67, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 49166.67},
  {"row": 194, "employeeId": "1074", "name": "Adibh Ramteke", "isActive": true, "department": "MEDICAL", "designation": "TECHNICIAN", "paidDays": 29, "unpaidDays": 1, "grossWages": 95000.0, "earned": 91833.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 91833.33},
  {"row": 195, "employeeId": "1075", "name": "Yuvraj", "isActive": true, "department": "MEDICAL", "designation": "CLINIC MANAGER", "paidDays": 14, "unpaidDays": 16, "grossWages": 32000.0, "earned": 14933.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 14933.33},
  {"row": 196, "employeeId": "1077", "name": "Urmila", "isActive": true, "department": "HOUSE KEEPING", "designation": "HOUSE KEEPING", "paidDays": 10, "unpaidDays": 20, "grossWages": 12000.0, "earned": 4000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 4000.0},
  {"row": 197, "employeeId": "1078", "name": "Radha", "isActive": true, "department": "HOUSE KEEPING", "designation": "HOUSE KEEPING", "paidDays": 30, "unpaidDays": 0, "grossWages": 12000.0, "earned": 12000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 12000.0},
  {"row": 198, "employeeId": "1079", "name": "Sunil Kumar", "isActive": true, "department": "HOUSE KEEPING", "designation": "OFFICE BOY", "paidDays": 0, "unpaidDays": 30, "grossWages": 14000.0, "earned": 0.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 0.0},
  {"row": 199, "employeeId": "1080", "name": "Meena Barekzai", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 30, "unpaidDays": 0, "grossWages": 18000.0, "earned": 18000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 18000.0},
  {"row": 200, "employeeId": "1086", "name": "Mamta", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 29.5, "unpaidDays": 0.5, "grossWages": 13500.0, "earned": 13275.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13275.0},
  {"row": 201, "employeeId": "1090", "name": "Taniya Pawar", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 24.5, "unpaidDays": 5.5, "grossWages": 14000.0, "earned": 11433.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 11433.33},
  {"row": 202, "employeeId": "1091", "name": "Preeti Singh", "isActive": false, "department": "SALES", "designation": "TELECALLER", "paidDays": 16.5, "unpaidDays": 10.5, "grossWages": 13000.0, "earned": 7150.0, "extras": 0.0, "penalties": 100.0, "otherDeductions": 0.0, "toPay": 7050.0},
  {"row": 203, "employeeId": "1092", "name": "Manoj", "isActive": true, "department": "MEDICAL", "designation": "TECHNICIAN", "paidDays": 0, "unpaidDays": 30, "grossWages": 70000.0, "earned": 0.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 0.0},
  {"row": 204, "employeeId": "1093", "name": "Rounak Singh", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 29, "unpaidDays": 1, "grossWages": 13000.0, "earned": 12566.67, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 12566.67},
  {"row": 205, "employeeId": "1096", "name": "Anu", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 28.5, "unpaidDays": 1.5, "grossWages": 13500.0, "earned": 12825.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 12825.0},
  {"row": 206, "employeeId": "1099", "name": "Bhumika Yadav", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 14, "unpaidDays": 16, "grossWages": 13000.0, "earned": 6066.67, "extras": 0.0, "penalties": 100.0, "otherDeductions": 0.0, "toPay": 5966.67},
  {"row": 207, "employeeId": "1100", "name": "Aniket Saket", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 13000.0, "earned": 13000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13000.0},
  {"row": 208, "employeeId": "1101", "name": "Abhijeet Kumar Poddar", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 13000.0, "earned": 13000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13000.0},
  {"row": 209, "employeeId": "1102", "name": "Ajay", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 29.5, "unpaidDays": 0.5, "grossWages": 13000.0, "earned": 12783.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 12783.33},
  {"row": 210, "employeeId": "1105", "name": "Khushi Rajput", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 15, "unpaidDays": 15, "grossWages": 15500.0, "earned": 7750.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 7750.0},
  {"row": 211, "employeeId": "1106", "name": "Sneha", "isActive": true, "department": "MEDICAL", "designation": "RECEPTIONIST", "paidDays": 28, "unpaidDays": 2, "grossWages": 13000.0, "earned": 12133.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 12133.33},
  {"row": 212, "employeeId": "1109", "name": "Kusum", "isActive": false, "department": "SALES", "designation": "TELECALLER", "paidDays": 5, "unpaidDays": 22, "grossWages": 12000.0, "earned": 2000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 2000.0},
  {"row": 213, "employeeId": "1110", "name": "Nikki Kumari", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 29.5, "unpaidDays": 0.5, "grossWages": 13000.0, "earned": 12783.33, "extras": 0.0, "penalties": 100.0, "otherDeductions": 0.0, "toPay": 12683.33},
  {"row": 214, "employeeId": "1111", "name": "Sudha", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 13000.0, "earned": 13000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13000.0},
  {"row": 215, "employeeId": "1112", "name": "Rahul Soni", "isActive": true, "department": "MEDICAL", "designation": "Pharmacist", "paidDays": 29.5, "unpaidDays": 0.5, "grossWages": 18500.0, "earned": 18191.67, "extras": 0.0, "penalties": 1000.0, "otherDeductions": 0.0, "toPay": 17191.67},
  {"row": 216, "employeeId": "1115", "name": "Vivek", "isActive": true, "department": "MEDICAL", "designation": "Stock & Medicine", "paidDays": 23, "unpaidDays": 7, "grossWages": 16000.0, "earned": 12266.67, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 12266.67},
  {"row": 217, "employeeId": "1116", "name": "Neetu", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 29, "unpaidDays": 1, "grossWages": 11000.0, "earned": 10633.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 10633.33},
  {"row": 218, "employeeId": "1117", "name": "Ajay", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 5.5, "unpaidDays": 24.5, "grossWages": 13000.0, "earned": 2383.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 2383.33},
  {"row": 219, "employeeId": "1121", "name": "Vanshika Singh", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 27.5, "unpaidDays": 2.5, "grossWages": 13000.0, "earned": 11916.67, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 11916.67},
  {"row": 220, "employeeId": "1123", "name": "Frozan Gul Mohammadi", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 30, "unpaidDays": 0, "grossWages": 12000.0, "earned": 12000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 12000.0},
  {"row": 221, "employeeId": "1124", "name": "Arif Waziri", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 1, "unpaidDays": 29, "grossWages": 12000.0, "earned": 400.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 400.0},
  {"row": 222, "employeeId": "1125", "name": "Sashank", "isActive": true, "department": "MEDICAL", "designation": "TECHNICIAN", "paidDays": 30, "unpaidDays": 0, "grossWages": 90000.0, "earned": 90000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 90000.0},
  {"row": 223, "employeeId": "1126", "name": "Rakhi", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 30, "unpaidDays": 0, "grossWages": 12000.0, "earned": 12000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 12000.0},
  {"row": 224, "employeeId": "1128", "name": "Harsh Kumar Keshri", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 13000.0, "earned": 13000.0, "extras": 0.0, "penalties": 100.0, "otherDeductions": 0.0, "toPay": 12900.0},
  {"row": 225, "employeeId": "1130", "name": "Tanvi", "isActive": true, "department": "SALES", "designation": "After Surgery", "paidDays": 29.5, "unpaidDays": 0.5, "grossWages": 13000.0, "earned": 12783.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 12783.33},
  {"row": 226, "employeeId": "1131", "name": "Meenakshi Ahuja", "isActive": true, "department": "SALES", "designation": "TEAM LEADER", "paidDays": 30, "unpaidDays": 0, "grossWages": 25000.0, "earned": 25000.0, "extras": 0.0, "penalties": 200.0, "otherDeductions": 0.0, "toPay": 24800.0},
  {"row": 227, "employeeId": "1133", "name": "Rakhi", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 14500.0, "earned": 14500.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 14500.0},
  {"row": 228, "employeeId": "1134", "name": "Anamika Kumari", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 14000.0, "earned": 14000.0, "extras": 0.0, "penalties": 200.0, "otherDeductions": 0.0, "toPay": 13800.0},
  {"row": 229, "employeeId": "1135", "name": "Kashish", "isActive": false, "department": "SALES", "designation": "TELECALLER", "paidDays": 16, "unpaidDays": 11, "grossWages": 13000.0, "earned": 6933.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 6933.33},
  {"row": 230, "employeeId": "1136", "name": "Disha Behrani", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 13500.0, "earned": 13500.0, "extras": 0.0, "penalties": 200.0, "otherDeductions": 0.0, "toPay": 13300.0},
  {"row": 231, "employeeId": "1137", "name": "Mohd Aman saifi", "isActive": false, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 30, "unpaidDays": 0, "grossWages": 12000.0, "earned": 12000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 12000.0},
  {"row": 232, "employeeId": "1138", "name": "Priyanshi", "isActive": true, "department": "MEDICAL", "designation": "PRP Staff", "paidDays": 29.5, "unpaidDays": 0.5, "grossWages": 15000.0, "earned": 14750.0, "extras": 0.0, "penalties": 100.0, "otherDeductions": 0.0, "toPay": 14650.0},
  {"row": 233, "employeeId": "1139", "name": "Manisha Yadav", "isActive": true, "department": "MEDICAL", "designation": "PRP Staff", "paidDays": 30, "unpaidDays": 0, "grossWages": 15000.0, "earned": 15000.0, "extras": 0.0, "penalties": 100.0, "otherDeductions": 0.0, "toPay": 14900.0},
  {"row": 234, "employeeId": "1142", "name": "Alankrita Singh", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 29.5, "unpaidDays": 0.5, "grossWages": 14000.0, "earned": 13766.67, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13766.67},
  {"row": 235, "employeeId": "1143", "name": "Anchal", "isActive": true, "department": "MEDICAL", "designation": "RECEPTIONIST", "paidDays": 27.5, "unpaidDays": 2.5, "grossWages": 14000.0, "earned": 12833.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 12833.33},
  {"row": 236, "employeeId": "1147", "name": "Parul Jain", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 11.5, "unpaidDays": 18.5, "grossWages": 13000.0, "earned": 4983.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 4983.33},
  {"row": 237, "employeeId": "1149", "name": "Kiran", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 13000.0, "earned": 13000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13000.0},
  {"row": 238, "employeeId": "1150", "name": "Rohit Kumar", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 13000.0, "earned": 13000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13000.0},
  {"row": 239, "employeeId": "1152", "name": "Himanshu Saxena", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 29.5, "unpaidDays": 0.5, "grossWages": 15000.0, "earned": 14750.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 14750.0},
  {"row": 240, "employeeId": "1154", "name": "Bhoomi Singh", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 13000.0, "earned": 13000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13000.0},
  {"row": 241, "employeeId": "1156", "name": "Pratiksha", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 13000.0, "earned": 13000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13000.0},
  {"row": 242, "employeeId": "1157", "name": "Priti Raw", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 14000.0, "earned": 14000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 14000.0},
  {"row": 243, "employeeId": "1161", "name": "Dr Bobby Garg", "isActive": true, "department": "MEDICAL", "designation": "MDS Doctor", "paidDays": 30, "unpaidDays": 0, "grossWages": 60000.0, "earned": 60000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 60000.0},
  {"row": 244, "employeeId": "1163", "name": "Adnan khan", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 30, "unpaidDays": 0, "grossWages": 13000.0, "earned": 13000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13000.0},
  {"row": 245, "employeeId": "1164", "name": "Sakshi", "isActive": false, "department": "SALES", "designation": "TELECALLER", "paidDays": 14, "unpaidDays": 13, "grossWages": 13000.0, "earned": 6066.67, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 6066.67},
  {"row": 246, "employeeId": "1170", "name": "Aman Kumar", "isActive": true, "department": "MEDICAL", "designation": "TECHNICIAN", "paidDays": 30, "unpaidDays": 0, "grossWages": 70000.0, "earned": 70000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 70000.0},
  {"row": 247, "employeeId": "1172", "name": "Rekha", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 5, "unpaidDays": 25, "grossWages": 14000.0, "earned": 2333.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 2333.33},
  {"row": 248, "employeeId": "1173", "name": "Nitin", "isActive": true, "department": "MEDICAL", "designation": "NURSING", "paidDays": 18, "unpaidDays": 12, "grossWages": 14000.0, "earned": 8400.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 8400.0},
  {"row": 249, "employeeId": "1174", "name": "Ruchi mehra", "isActive": true, "department": "MEDICAL", "designation": "RECEPTIONIST", "paidDays": 29, "unpaidDays": 1, "grossWages": 15000.0, "earned": 14500.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 14500.0},
  {"row": 250, "employeeId": "1175", "name": "Mursal", "isActive": true, "department": "MEDICAL", "designation": "COUNSELLOR", "paidDays": 30, "unpaidDays": 0, "grossWages": 30000.0, "earned": 30000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 30000.0},
  {"row": 251, "employeeId": "1176", "name": "Bhawna", "isActive": false, "department": "MEDICAL", "designation": "RECEPTIONIST", "paidDays": 5, "unpaidDays": 11, "grossWages": 14000.0, "earned": 2333.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 2333.33},
  {"row": 252, "employeeId": "1177", "name": "Ashish Ranjan Sharma", "isActive": false, "department": "MEDICAL", "designation": "NURSING", "paidDays": 6, "unpaidDays": 10, "grossWages": 18000.0, "earned": 3600.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 3600.0},
  {"row": 253, "employeeId": "1178", "name": "Rani Yadav", "isActive": false, "department": "MEDICAL", "designation": "NURSING", "paidDays": 5, "unpaidDays": 6, "grossWages": 15000.0, "earned": 2500.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 2500.0},
  {"row": 254, "employeeId": "1179", "name": "Annu", "isActive": false, "department": "MEDICAL", "designation": "NURSING", "paidDays": 5, "unpaidDays": 11, "grossWages": 18000.0, "earned": 3000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 3000.0},
  {"row": 255, "employeeId": "1180", "name": "Vivek Kumar", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 23.5, "unpaidDays": 6.5, "grossWages": 18000.0, "earned": 14100.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 14100.0},
  {"row": 256, "employeeId": "1181", "name": "Kajal", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 15000.0, "earned": 15000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 15000.0},
  {"row": 257, "employeeId": "1182", "name": "Sonu Kumar", "isActive": true, "department": "accounts", "designation": "Accounts Intern", "paidDays": 27.5, "unpaidDays": 2.5, "grossWages": 10000.0, "earned": 9166.67, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 9166.67},
  {"row": 258, "employeeId": "1183", "name": "Lavanya Narula", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 29, "unpaidDays": 1, "grossWages": 13000.0, "earned": 12566.67, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 12566.67},
  {"row": 259, "employeeId": "1185", "name": "Anshu Kumar", "isActive": false, "department": "SALES", "designation": "TELECALLER", "paidDays": 22.5, "unpaidDays": 7.5, "grossWages": 15000.0, "earned": 11250.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 11250.0},
  {"row": 260, "employeeId": "1186", "name": "Simran", "isActive": false, "department": "SALES", "designation": "TELECALLER", "paidDays": 19, "unpaidDays": 11, "grossWages": 13000.0, "earned": 8233.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 8233.33},
  {"row": 261, "employeeId": "1187", "name": "Rohit Gupta", "isActive": true, "department": "SALES", "designation": "TEAM LEADER", "paidDays": 24, "unpaidDays": 6, "grossWages": 32000.0, "earned": 25600.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 25600.0},
  {"row": 262, "employeeId": "1188", "name": "Krishna Bairwa", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 2, "unpaidDays": 28, "grossWages": 15000.0, "earned": 1000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 1000.0},
  {"row": 263, "employeeId": "1189", "name": "Md Sameer", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 30, "unpaidDays": 0, "grossWages": 14000.0, "earned": 14000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 14000.0},
  {"row": 264, "employeeId": "1190", "name": "jiraak", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 30, "unpaidDays": 0, "grossWages": 15000.0, "earned": 15000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 15000.0},
  {"row": 265, "employeeId": "1191", "name": "Latha", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 27.5, "unpaidDays": 2.5, "grossWages": 15000.0, "earned": 13750.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13750.0},
  {"row": 266, "employeeId": "1192", "name": "Tannu", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 26, "unpaidDays": 4, "grossWages": 13000.0, "earned": 11266.67, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 11266.67},
  {"row": 267, "employeeId": "1193", "name": "Varsha Kumari", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 15, "unpaidDays": 15, "grossWages": 13000.0, "earned": 6500.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 6500.0},
  {"row": 268, "employeeId": "1195", "name": "Dr Nishu Arora", "isActive": true, "department": "MEDICAL", "designation": "BDS Doctor", "paidDays": 30, "unpaidDays": 0, "grossWages": 35000.0, "earned": 35000.0, "extras": 0.0, "penalties": 1500.0, "otherDeductions": 0.0, "toPay": 33500.0},
  {"row": 269, "employeeId": "1197", "name": "Dr Ajeet Kumar Gupta", "isActive": true, "department": "MEDICAL", "designation": "RMO Doctor", "paidDays": 0, "unpaidDays": 30, "grossWages": 35000.0, "earned": 0.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 0.0},
  {"row": 270, "employeeId": "1198", "name": "Dr Rahul Ranjan", "isActive": true, "department": "MEDICAL", "designation": "BDS Doctor", "paidDays": 30, "unpaidDays": 0, "grossWages": 30000.0, "earned": 30000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 30000.0},
  {"row": 271, "employeeId": "1199", "name": "Dr Tanmay Kaushik", "isActive": true, "department": "MEDICAL", "designation": "MDS Doctor", "paidDays": 13, "unpaidDays": 17, "grossWages": 60000.0, "earned": 26000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 26000.0},
  {"row": 272, "employeeId": "1200", "name": "Dr Safiya Naiyar", "isActive": true, "department": "MEDICAL", "designation": "Dermatologist & Cosmetologist", "paidDays": 25, "unpaidDays": 5, "grossWages": 45000.0, "earned": 37500.0, "extras": 0.0, "penalties": 1500.0, "otherDeductions": 0.0, "toPay": 36000.0},
  {"row": 273, "employeeId": "1201", "name": "Dr Nupur", "isActive": true, "department": "MEDICAL", "designation": "BDS Doctor", "paidDays": 0, "unpaidDays": 30, "grossWages": 25000.0, "earned": 0.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 0.0},
  {"row": 274, "employeeId": "1203", "name": "Amaan Nadeem", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 26, "unpaidDays": 4, "grossWages": 13500.0, "earned": 11700.0, "extras": 0.0, "penalties": 300.0, "otherDeductions": 0.0, "toPay": 11400.0},
  {"row": 275, "employeeId": "1204", "name": "Jyoti Gupta", "isActive": true, "department": "MEDICAL", "designation": "NURSING", "paidDays": 29.5, "unpaidDays": 0.5, "grossWages": 13000.0, "earned": 12783.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 12783.33},
  {"row": 276, "employeeId": "1205", "name": "Muskan", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 15.5, "unpaidDays": 14.5, "grossWages": 14000.0, "earned": 7233.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 7233.33},
  {"row": 277, "employeeId": "1209", "name": "Paras Chauhan", "isActive": false, "department": "SALES", "designation": "TELECALLER", "paidDays": 5.5, "unpaidDays": 10.5, "grossWages": 13000.0, "earned": 2383.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 2383.33},
  {"row": 278, "employeeId": "1210", "name": "Aman Deep", "isActive": false, "department": "SALES", "designation": "TEAM LEADER", "paidDays": 0, "unpaidDays": 6, "grossWages": 28000.0, "earned": 0.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 0.0},
  {"row": 279, "employeeId": "1211", "name": "Anmol", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 13000.0, "earned": 13000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13000.0},
  {"row": 280, "employeeId": "1212", "name": "Sonam", "isActive": false, "department": "SALES", "designation": "TELECALLER", "paidDays": 11.5, "unpaidDays": 15.5, "grossWages": 13000.0, "earned": 4983.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 4983.33},
  {"row": 281, "employeeId": "1213", "name": "Ashish", "isActive": false, "department": "HOUSE KEEPING", "designation": "OFFICE BOY", "paidDays": 0, "unpaidDays": 16, "grossWages": 12000.0, "earned": 0.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 0.0},
  {"row": 282, "employeeId": "1214", "name": "Priya", "isActive": false, "department": "SALES", "designation": "TELECALLER", "paidDays": 0, "unpaidDays": 6, "grossWages": 13000.0, "earned": 0.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 0.0},
  {"row": 283, "employeeId": "1215", "name": "Samarjeet Singh", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 30, "unpaidDays": 0, "grossWages": 13000.0, "earned": 13000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13000.0},
  {"row": 284, "employeeId": "1216", "name": "Deepanshu", "isActive": false, "department": "SALES", "designation": "TELECALLER", "paidDays": 0, "unpaidDays": 6, "grossWages": 13000.0, "earned": 0.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 0.0},
  {"row": 285, "employeeId": "1217", "name": "Khushi", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 12000.0, "earned": 12000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 12000.0},
  {"row": 286, "employeeId": "1218", "name": "Shital Bhardwaj", "isActive": false, "department": "SALES", "designation": "TELECALLER", "paidDays": 0, "unpaidDays": 6, "grossWages": 13000.0, "earned": 0.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 0.0},
  {"row": 287, "employeeId": "1219", "name": "Nabiya", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 16, "unpaidDays": 14, "grossWages": 13500.0, "earned": 7200.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 7200.0},
  {"row": 288, "employeeId": "1221", "name": "Anas", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 6.5, "unpaidDays": 23.5, "grossWages": 13000.0, "earned": 2816.67, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 2816.67},
  {"row": 289, "employeeId": "1222", "name": "OM Sharma", "isActive": false, "department": "SALES", "designation": "TELECALLER", "paidDays": 1, "unpaidDays": 26, "grossWages": 13000.0, "earned": 433.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 433.33},
  {"row": 290, "employeeId": "1223", "name": "Suruchi Kumari", "isActive": false, "department": "SALES", "designation": "TELECALLER", "paidDays": 13, "unpaidDays": 14, "grossWages": 13000.0, "earned": 5633.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 5633.33},
  {"row": 291, "employeeId": "1224", "name": "Disha", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 28, "unpaidDays": 2, "grossWages": 13000.0, "earned": 12133.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 12133.33},
  {"row": 292, "employeeId": "1225", "name": "Nikhil", "isActive": false, "department": "SALES", "designation": "TELECALLER", "paidDays": 4.5, "unpaidDays": 9.5, "grossWages": 13000.0, "earned": 1950.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 1950.0},
  {"row": 293, "employeeId": "1226", "name": "Prakhar Tyagi", "isActive": false, "department": "SALES", "designation": "TELECALLER", "paidDays": 6, "unpaidDays": 8, "grossWages": 13000.0, "earned": 2600.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 2600.0},
  {"row": 294, "employeeId": "1227", "name": "Mustafa Noureldin Mohamed", "isActive": true, "department": "MEDICAL", "designation": "RECEPTIONIST", "paidDays": 29, "unpaidDays": 1, "grossWages": 15000.0, "earned": 14500.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 14500.0},
  {"row": 295, "employeeId": "1228", "name": "Divya", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 28, "unpaidDays": 2, "grossWages": 13000.0, "earned": 12133.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 12133.33},
  {"row": 296, "employeeId": "1229", "name": "Riya", "isActive": false, "department": "SALES", "designation": "TELECALLER", "paidDays": 5, "unpaidDays": 11, "grossWages": 12500.0, "earned": 2083.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 2083.33},
  {"row": 297, "employeeId": "1230", "name": "Nishikanta mandal", "isActive": true, "department": "HOUSE KEEPING", "designation": "OFFICE BOY", "paidDays": 22.5, "unpaidDays": 7.5, "grossWages": 15000.0, "earned": 11250.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 11250.0},
  {"row": 298, "employeeId": "1231", "name": "Neha", "isActive": false, "department": "SALES", "designation": "TELECALLER", "paidDays": 18.5, "unpaidDays": 0.5, "grossWages": 13000.0, "earned": 8016.67, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 8016.67},
  {"row": 299, "employeeId": "1232", "name": "Sakshi Kumari", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 13000.0, "earned": 13000.0, "extras": 0.0, "penalties": 100.0, "otherDeductions": 0.0, "toPay": 12900.0},
  {"row": 300, "employeeId": "1234", "name": "Noori", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 14.5, "unpaidDays": 15.5, "grossWages": 13000.0, "earned": 6283.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 6283.33},
  {"row": 301, "employeeId": "1235", "name": "Gulistha Parveen", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 14000.0, "earned": 14000.0, "extras": 0.0, "penalties": 300.0, "otherDeductions": 0.0, "toPay": 13700.0},
  {"row": 302, "employeeId": "1236", "name": "Ritu", "isActive": false, "department": "SALES", "designation": "TELECALLER", "paidDays": 0, "unpaidDays": 6, "grossWages": 13000.0, "earned": 0.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 0.0},
  {"row": 303, "employeeId": "1237", "name": "Mohd Faizal Zaidi", "isActive": false, "department": "SALES", "designation": "TELECALLER", "paidDays": 20, "unpaidDays": 10, "grossWages": 14000.0, "earned": 9333.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 9333.33},
  {"row": 304, "employeeId": "1238", "name": "Aakash", "isActive": false, "department": "SALES", "designation": "Collection Sales", "paidDays": 2.5, "unpaidDays": 3.5, "grossWages": 25000.0, "earned": 2083.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 2083.33},
  {"row": 305, "employeeId": "1239", "name": "Prachi Pandey", "isActive": false, "department": "SALES", "designation": "TELECALLER", "paidDays": 10, "unpaidDays": 17, "grossWages": 13000.0, "earned": 4333.33, "extras": 0.0, "penalties": 100.0, "otherDeductions": 0.0, "toPay": 4233.33},
  {"row": 306, "employeeId": "1240", "name": "Kriti", "isActive": false, "department": "SALES", "designation": "TELECALLER", "paidDays": 17, "unpaidDays": 13, "grossWages": 14000.0, "earned": 7933.33, "extras": 0.0, "penalties": 200.0, "otherDeductions": 0.0, "toPay": 7733.33},
  {"row": 307, "employeeId": "1241", "name": "DIPENDER KUMAR", "isActive": false, "department": "MEDICAL", "designation": "Implantr", "paidDays": 14, "unpaidDays": 16, "grossWages": 28000.0, "earned": 13066.67, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13066.67},
  {"row": 308, "employeeId": "1242", "name": "Seema Kumari", "isActive": false, "department": "SALES", "designation": "TELECALLER", "paidDays": 21.5, "unpaidDays": 8.5, "grossWages": 14000.0, "earned": 10033.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 10033.33},
  {"row": 309, "employeeId": "1243", "name": "Jatin", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 13500.0, "earned": 13500.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13500.0},
  {"row": 310, "employeeId": "1244", "name": "Anchal", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 30, "unpaidDays": 0, "grossWages": 14000.0, "earned": 14000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 14000.0},
  {"row": 311, "employeeId": "1245", "name": "vivek kumar", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 30, "unpaidDays": 0, "grossWages": 13000.0, "earned": 13000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13000.0},
  {"row": 312, "employeeId": "1246", "name": "Dr Subba Reddy", "isActive": true, "department": "MEDICAL", "designation": "MDS Doctor", "paidDays": 30, "unpaidDays": 0, "grossWages": 85000.0, "earned": 85000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 85000.0},
  {"row": 313, "employeeId": "1247", "name": "Yogesh Kumar Insha", "isActive": true, "department": "MEDICAL", "designation": "TECHNICIAN", "paidDays": 26, "unpaidDays": 4, "grossWages": 60000.0, "earned": 52000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 52000.0},
  {"row": 314, "employeeId": "1249", "name": "Kanishka", "isActive": false, "department": "SALES", "designation": "TELECALLER", "paidDays": 13.5, "unpaidDays": 1.5, "grossWages": 13000.0, "earned": 5850.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 5850.0},
  {"row": 315, "employeeId": "1250", "name": "Priyanka Chauhan", "isActive": true, "department": "HR", "designation": "HR GENERALIST", "paidDays": 6, "unpaidDays": 21, "grossWages": 20000.0, "earned": 4000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 4000.0},
  {"row": 316, "employeeId": "1251", "name": "Himanshu", "isActive": true, "department": "MARKETING", "designation": "CAMERAMAN", "paidDays": 13, "unpaidDays": 12, "grossWages": 15000.0, "earned": 6500.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 6500.0},
  {"row": 317, "employeeId": "1252", "name": "Anjali Yadav", "isActive": true, "department": "MEDICAL", "designation": "NURSING", "paidDays": 30, "unpaidDays": 0, "grossWages": 15000.0, "earned": 15000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 15000.0},
  {"row": 318, "employeeId": "1253", "name": "Neeraj", "isActive": false, "department": "SALES", "designation": "TELECALLER", "paidDays": 16.5, "unpaidDays": 0.5, "grossWages": 12000.0, "earned": 6600.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 6600.0},
  {"row": 319, "employeeId": "1254", "name": "Disha Biswas", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 22, "unpaidDays": 7, "grossWages": 15000.0, "earned": 11000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 11000.0},
  {"row": 320, "employeeId": "1255", "name": "Pranjal Joshi", "isActive": false, "department": "SALES", "designation": "Executive Assistant", "paidDays": 7, "unpaidDays": 5, "grossWages": 15000.0, "earned": 3500.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 3500.0},
  {"row": 321, "employeeId": "1256", "name": "Lovely Kumari", "isActive": true, "department": "MEDICAL", "designation": "NURSING", "paidDays": 30, "unpaidDays": 0, "grossWages": 13000.0, "earned": 13000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 13000.0},
  {"row": 322, "employeeId": "1257", "name": "Mohd Areeb Mirza", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 9.5, "unpaidDays": 16.5, "grossWages": 15000.0, "earned": 4750.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 4750.0},
  {"row": 323, "employeeId": "1258", "name": "Mansi Sharma", "isActive": true, "department": "SALES", "designation": "MIS Executive", "paidDays": 29.5, "unpaidDays": 0.5, "grossWages": 16000.0, "earned": 15733.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 15733.33},
  {"row": 324, "employeeId": "1259", "name": "Mukesh Kushwaha", "isActive": true, "department": "HOUSE KEEPING", "designation": "OFFICE BOY", "paidDays": 21, "unpaidDays": 0, "grossWages": 15000.0, "earned": 10500.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 10500.0},
  {"row": 325, "employeeId": "1265", "name": "Rekha Kumari", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 12, "unpaidDays": 0, "grossWages": 13000.0, "earned": 5200.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 5200.0},
  {"row": 326, "employeeId": "1266", "name": "Atefaibrahimi", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 7, "unpaidDays": 0, "grossWages": 17000.0, "earned": 3966.67, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 3966.67},
  {"row": 327, "employeeId": "1267", "name": "Roya Ahmadi", "isActive": true, "department": "MEDICAL", "designation": "OT STAFF", "paidDays": 7, "unpaidDays": 0, "grossWages": 17000.0, "earned": 3966.67, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 3966.67},
  {"row": 328, "employeeId": "1268", "name": "Rounak", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 0, "unpaidDays": 5, "grossWages": 12500.0, "earned": 0.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 0.0},
  {"row": 329, "employeeId": "1269", "name": "Anmol", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 5, "unpaidDays": 0, "grossWages": 13000.0, "earned": 2166.67, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 2166.67},
  {"row": 330, "employeeId": "1270", "name": "Dr Aaheli Biswas", "isActive": true, "department": "MEDICAL", "designation": "MDS Doctor", "paidDays": 6, "unpaidDays": 0, "grossWages": 55000.0, "earned": 11000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 11000.0},
  {"row": 331, "employeeId": "1271", "name": "Riya", "isActive": true, "department": "HR", "designation": "RECEPTIONIST", "paidDays": 2, "unpaidDays": 0, "grossWages": 15000.0, "earned": 1000.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 1000.0},
  {"row": 332, "employeeId": "1272", "name": "Nekpal", "isActive": true, "department": "HOUSE KEEPING", "designation": "OFFICE BOY", "paidDays": 2, "unpaidDays": 0, "grossWages": 14500.0, "earned": 966.66, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 966.66},
  {"row": 333, "employeeId": "1273", "name": "Iram", "isActive": false, "department": "MEDICAL", "designation": "NURSING STAFF", "paidDays": 2, "unpaidDays": 0, "grossWages": 18000.0, "earned": 1200.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 1200.0},
  {"row": 334, "employeeId": "1274", "name": "Nishant Sharma", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 1, "unpaidDays": 0, "grossWages": 13000.0, "earned": 433.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 433.33},
  {"row": 335, "employeeId": "1275", "name": "Bhumi Thapa", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 1, "unpaidDays": 0, "grossWages": 13500.0, "earned": 450.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 450.0},
  {"row": 336, "employeeId": "1276", "name": "Taniya Mathur", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 1, "unpaidDays": 0, "grossWages": 13000.0, "earned": 433.33, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 433.33},
  {"row": 337, "employeeId": "1277", "name": "Kuhoo Sharma", "isActive": true, "department": "SALES", "designation": "TELECALLER", "paidDays": 1, "unpaidDays": 0, "grossWages": 13500.0, "earned": 450.0, "extras": 0.0, "penalties": 0.0, "otherDeductions": 0.0, "toPay": 450.0}
];

// ============================== SETUP ======================================

const argv = process.argv.slice(2);
const has = (f) => argv.includes(f);
const COMMIT = has("--commit");
const CREATE_MISSING = has("--create-missing");
const TRUST_IDS = has("--trust-ids");
const VERBOSE = has("--verbose");
const REVERT_ID = (argv.find((a) => a.startsWith("--revert=")) || "").split("=")[1] || null;

const BATCH_ID = REVERT_ID || `SAL-${PERIOD.year}-${String(PERIOD.month).padStart(2, "0")}-${Date.now()}`;

const MONGODB_URI = process.env.MONGODB_URI;
if (!MONGODB_URI) {
  console.error("MONGODB_URI is not set. Run with: node --env-file=.env.local scripts/import-salary-nov2026.mjs");
  process.exit(1);
}

const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const monthName = (m) => MONTHS[m - 1] || String(m);
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const inr = (n) => "₹" + Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const isObjectId = (v) => typeof v === "string" && /^[a-f0-9]{24}$/i.test(v);
const oid = (v) => new mongoose.Types.ObjectId(String(v));

const norm = (s) => String(s || "").toLowerCase().replace(/\(inactive\)/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
const STOP = new Set(["dr", "md", "mohd", "mohammad", "kumar", "kumari", "singh", "the", "telecaller", "maid", "external", "merged"]);
const tokens = (s) => norm(s).split(" ").filter((t) => t.length > 1 && !STOP.has(t));
function namesLookAlike(a, b) {
  const ta = tokens(a), tb = tokens(b);
  if (!ta.length || !tb.length) return norm(a) === norm(b);
  // shared word, or one is a prefix of the other ("Nikki" vs "Nikita Nikki", "Tannnu" vs "Tannu")
  return ta.some((x) => tb.some((y) => x === y || (x.length >= 4 && y.length >= 4 && (x.startsWith(y) || y.startsWith(x)))));
}
// "RM-00202" and "RM-0202" -> "rm-202"; "0031" -> "31"
const looseId = (id) => String(id || "").trim().toLowerCase().replace(/(\d+)/g, (d) => String(Number(d)));

const log = {
  head: (t) => console.log(`\n${"═".repeat(76)}\n  ${t}\n${"═".repeat(76)}`),
  step: (t) => console.log(`\n── ${t} ${"─".repeat(Math.max(0, 70 - t.length))}`),
  ok:   (t) => console.log(`   ✓ ${t}`),
  warn: (t) => console.log(`   ⚠ ${t}`),
  err:  (t) => console.log(`   ✗ ${t}`),
  info: (t) => console.log(`     ${t}`),
};

const report = {
  batchId: BATCH_ID,
  mode: REVERT_ID ? "revert" : COMMIT ? "commit" : "dry-run",
  period: PERIOD,
  sourceFile: SOURCE_FILE,
  startedAt: new Date().toISOString(),
  sheet: { rows: ROWS.length, totalToPay: round2(ROWS.reduce((s, r) => s + r.toPay, 0)) },
  matched: [],
  nameMismatch: [],
  ambiguous: [],
  unmatched: [],
  duplicateInSheet: [],
  employeesCreated: [],
  payablesCreated: [],
  payablesSkipped: [],
  payablesFailed: [],
  periodLockWarnings: [],
  reverted: null,
};

function writeReport() {
  const dir = path.join(process.cwd(), "scripts", "reports");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `salary-import-${BATCH_ID}.json`);
  report.finishedAt = new Date().toISOString();
  fs.writeFileSync(file, JSON.stringify(report, null, 2));
  log.ok(`Report written to ${path.relative(process.cwd(), file)}`);
}

const listSome = (arr, fmt, n = 8) => {
  (VERBOSE ? arr : arr.slice(0, n)).forEach((x) => log.info(fmt(x)));
  if (!VERBOSE && arr.length > n) log.info(`… and ${arr.length - n} more (see report, or use --verbose)`);
};

// ============================== PHASE 0: validate config ===================

function validateConfig() {
  log.step("PHASE 0 — Config check");
  if (!ALL_BRANCHES.includes(DEFAULT_BRANCH)) throw new Error(`DEFAULT_BRANCH "${DEFAULT_BRANCH}" is not a valid branch`);
  if (DUE_DATE && isNaN(new Date(DUE_DATE))) throw new Error(`DUE_DATE "${DUE_DATE}" is not a valid date`);
  for (const [k, v] of Object.entries(MANUAL_MATCH)) {
    if (!isObjectId(v)) throw new Error(`MANUAL_MATCH["${k}"] = "${v}" is not a 24-char ObjectId`);
  }
  const ids = new Map();
  for (const r of ROWS) {
    if (ids.has(r.employeeId)) throw new Error(`Employee ID "${r.employeeId}" appears twice in the sheet (rows ${ids.get(r.employeeId)} and ${r.row})`);
    ids.set(r.employeeId, r.row);
  }
  log.ok(`Period ${monthName(PERIOD.month)} ${PERIOD.year}, due ${DUE_DATE || "(none)"}, default branch ${DEFAULT_BRANCH}`);
  log.ok(`${ROWS.length} sheet rows, total To Pay ${inr(report.sheet.totalToPay)}, ${ROWS.filter((r) => !(r.toPay > 0)).length} rows at ₹0`);
}

// ============================== PHASE 1: match employees ===================

async function matchEmployees(Employees) {
  log.step("PHASE 1 — Match sheet rows to CRM employees");

  const all = await Employees.find({})
    .project({ name: 1, employeeId: 1, branch: 1, isactive: 1, role: 1, mergedInto: 1 })
    .toArray();
  const byId = new Map(all.map((e) => [String(e._id), e]));
  log.info(`${all.length} employees loaded from the CRM`);

  // follow merge chains to the surviving record
  const survivor = (e) => {
    let cur = e, hops = 0;
    while (cur?.mergedInto && hops < 5) {
      const next = byId.get(String(cur.mergedInto));
      if (!next) break;
      cur = next; hops++;
    }
    return cur;
  };

  const byEmpId = new Map(), byLooseId = new Map(), byName = new Map();
  const push = (m, k, e) => { if (!k) return; if (!m.has(k)) m.set(k, []); m.get(k).push(e); };
  for (const e of all) {
    const id = String(e.employeeId || "").trim();
    push(byEmpId, id, e);
    push(byLooseId, looseId(id), e);
    if (!e.mergedInto) push(byName, norm(e.name), e);
  }
  const uniq = (list) => [...new Map(list.map((e) => { const s = survivor(e); return [String(s._id), s]; })).values()];

  const usedBy = new Map(); // employee _id -> sheet row (catch two rows -> same employee)

  for (const r of ROWS) {
    if (SKIP_IDS.includes(r.employeeId)) { r._status = "skipped"; continue; }

    let emp = null, via = "";

    if (MANUAL_MATCH[r.employeeId]) {
      emp = byId.get(MANUAL_MATCH[r.employeeId]);
      if (!emp) { report.unmatched.push({ row: r.row, employeeId: r.employeeId, name: r.name, reason: `MANUAL_MATCH id ${MANUAL_MATCH[r.employeeId]} not found in DB` }); r._status = "unmatched"; continue; }
      emp = survivor(emp); via = "manual";
    }

    if (!emp) {
      let cands = uniq(byEmpId.get(r.employeeId) || []);
      via = "employeeId";
      if (!cands.length) { cands = uniq(byLooseId.get(looseId(r.employeeId)) || []); via = "employeeId~"; }

      if (cands.length > 1) {
        const lookAlike = cands.filter((e) => namesLookAlike(e.name, r.name));
        if (lookAlike.length === 1) cands = lookAlike;
        else {
          report.ambiguous.push({ row: r.row, employeeId: r.employeeId, name: r.name, candidates: cands.map((e) => ({ _id: String(e._id), name: e.name, employeeId: e.employeeId })) });
          r._status = "ambiguous"; continue;
        }
      }
      if (cands.length === 1) {
        const e = cands[0];
        if (!namesLookAlike(e.name, r.name) && !TRUST_IDS) {
          report.nameMismatch.push({ row: r.row, employeeId: r.employeeId, sheetName: r.name, crmName: e.name, crmId: String(e._id) });
          r._status = "nameMismatch"; continue;
        }
        emp = e;
      }
    }

    if (!emp) {
      const cands = (byName.get(norm(r.name)) || []).filter((e) => e.isactive !== false);
      const pool = cands.length ? cands : (byName.get(norm(r.name)) || []);
      if (pool.length === 1) { emp = pool[0]; via = "name"; }
      else if (pool.length > 1) {
        report.ambiguous.push({ row: r.row, employeeId: r.employeeId, name: r.name, candidates: pool.map((e) => ({ _id: String(e._id), name: e.name, employeeId: e.employeeId })) });
        r._status = "ambiguous"; continue;
      }
    }

    if (!emp) {
      report.unmatched.push({ row: r.row, employeeId: r.employeeId, name: r.name, designation: r.designation, toPay: r.toPay });
      r._status = "unmatched"; continue;
    }

    const key = String(emp._id);
    if (usedBy.has(key)) {
      const other = usedBy.get(key);
      report.duplicateInSheet.push({ row: r.row, employeeId: r.employeeId, name: r.name, sameEmployeeAs: { row: other.row, employeeId: other.employeeId, name: other.name }, crmId: key, crmName: emp.name });
      r._status = "duplicate"; continue;
    }
    usedBy.set(key, r);

    r._emp = emp; r._via = via; r._status = "matched";
    // other CRM records carrying the same Employee ID (duplicates) — checked for an
    // existing Nov payable too, so a manual entry on the twin record isn't paid twice
    r._siblings = uniq([...(byEmpId.get(r.employeeId) || []), ...(byLooseId.get(looseId(r.employeeId)) || [])])
      .filter((e) => String(e._id) !== key);
    report.matched.push({ row: r.row, employeeId: r.employeeId, sheetName: r.name, crmId: key, crmName: emp.name, crmEmployeeId: emp.employeeId || "", branch: emp.branch || "", via });
  }

  const countVia = (v) => report.matched.filter((m) => m.via === v).length;
  log.ok(`Matched ${report.matched.length}/${ROWS.length}  (by employeeId ${countVia("employeeId")}, by padded id ${countVia("employeeId~")}, by name ${countVia("name")}, manual ${countVia("manual")})`);

  const byNameMatches = report.matched.filter((m) => m.via === "name" || m.via === "employeeId~");
  if (byNameMatches.length) {
    log.warn(`${byNameMatches.length} matched without an exact Employee ID — double-check these:`);
    listSome(byNameMatches, (m) => `row ${m.row}  sheet ${m.employeeId} "${m.sheetName}"  →  CRM "${m.crmName}" (empId "${m.crmEmployeeId}", ${m.crmId})`);
  }
  if (report.nameMismatch.length) {
    log.warn(`${report.nameMismatch.length} Employee ID match(es) where the CRM name looks different — HELD BACK (add to MANUAL_MATCH or pass --trust-ids):`);
    listSome(report.nameMismatch, (m) => `row ${m.row}  ${m.employeeId}  sheet "${m.sheetName}"  vs  CRM "${m.crmName}" (${m.crmId})`);
  }
  if (report.ambiguous.length) {
    log.warn(`${report.ambiguous.length} ambiguous row(s) — more than one possible employee (resolve via MANUAL_MATCH):`);
    listSome(report.ambiguous, (a) => `row ${a.row}  ${a.employeeId} "${a.name}"  →  ${a.candidates.map((c) => `${c.name} [${c.employeeId || "-"}] ${c._id}`).join("  |  ")}`);
  }
  if (report.duplicateInSheet.length) {
    log.warn(`${report.duplicateInSheet.length} row(s) resolved to an employee already used by another row — skipped:`);
    listSome(report.duplicateInSheet, (d) => `row ${d.row} ${d.employeeId} "${d.name}"  same CRM employee as row ${d.sameEmployeeAs.row} ${d.sameEmployeeAs.employeeId} → "${d.crmName}"`);
  }
  if (report.unmatched.length) {
    const amt = report.unmatched.reduce((s, u) => s + (u.toPay || 0), 0);
    log.warn(`${report.unmatched.length} row(s) not found in the CRM (${inr(amt)})${CREATE_MISSING ? " — will be CREATED" : " — pass --create-missing to create them"}:`);
    listSome(report.unmatched, (u) => `row ${u.row}  ${u.employeeId}  "${u.name}"  ${u.designation || ""}  ${inr(u.toPay)}`);
  }
}

// ============================== PHASE 2: create missing employees ==========

async function createMissingEmployees(Employees) {
  if (!CREATE_MISSING) return;
  log.step("PHASE 2 — Create missing employees");

  const now = new Date();
  const docs = [];
  for (const u of report.unmatched) {
    if (u.reason) continue; // bad MANUAL_MATCH, not a genuinely missing person
    const r = ROWS.find((x) => x.row === u.row);
    if (!(r.toPay > 0)) continue; // nobody to pay, don't create a record just for ₹0
    const doc = {
      _id: new mongoose.Types.ObjectId(),
      name: r.name,
      phone: "",
      email: "",
      employeeId: r.employeeId,
      role: r.designation,
      isactive: r.isActive,
      branch: DEFAULT_BRANCH,
      patient: [],
      salaryStructure: { baseSalary: r.grossWages, salaryType: "Monthly", effectiveFrom: now },
      incentiveRate: 0,
      importBatch: BATCH_ID,
      createdAt: now,
      updatedAt: now,
    };
    docs.push(doc);
    r._emp = doc; r._via = "created"; r._status = "matched";
    report.employeesCreated.push({ row: r.row, employeeId: r.employeeId, name: r.name, _id: String(doc._id), role: doc.role, branch: doc.branch });
  }

  log.info(`${docs.length} employee(s) to create`);
  listSome(docs, (d) => `+ ${d.name} — ${d.role} — ${d.employeeId} — ${d.branch}`);
  if (docs.length && COMMIT) {
    await Employees.insertMany(docs, { ordered: false });
    log.ok(`Inserted ${docs.length} employees`);
  } else if (docs.length) {
    log.warn("DRY RUN — nothing inserted");
  }
}

// ============================== PHASE 3: period lock check =================

async function checkPeriodLock(db) {
  if (!DUE_DATE) return;
  const due = new Date(DUE_DATE);
  const closed = await db.collection("accountperiods").find({
    branch: null, isClosed: true, periodStart: { $lte: due }, periodEnd: { $gte: due },
  }).project({ account: 1, periodStart: 1, periodEnd: 1 }).toArray();
  const real = closed.filter((p) => new Date(p.periodStart).getTime() !== new Date(p.periodEnd).getTime());
  if (real.length) {
    report.periodLockWarnings = real.map((p) => ({ account: p.account, periodStart: p.periodStart, periodEnd: p.periodEnd }));
    log.warn(`Books are CLOSED on ${DUE_DATE} for: ${real.map((p) => p.account).join(", ")}. The app's own form would refuse a payable dated inside a fully-closed period — consider changing DUE_DATE.`);
  }
}

// ============================== PHASE 4: create payables ===================

async function createPayables(Payables) {
  log.step("PHASE 4 — Create SALARY payables");

  const candidates = [];
  for (const r of ROWS) {
    if (r._status !== "matched") {
      report.payablesSkipped.push({ row: r.row, employeeId: r.employeeId, name: r.name, toPay: r.toPay, reason: r._status || "not matched" });
      continue;
    }
    if (!(r.toPay > 0)) {
      report.payablesSkipped.push({ row: r.row, employeeId: r.employeeId, name: r.name, toPay: r.toPay, reason: "To Pay is 0" });
      continue;
    }
    candidates.push(r);
  }

  const existing = await Payables.find({
    purpose: "SALARY",
    "period.month": PERIOD.month,
    "period.year": PERIOD.year,
    isCancelled: { $ne: true },
    "payee.refId": { $in: candidates.flatMap((c) => [c._emp._id, ...(c._siblings || []).map((s) => s._id)]) },
  }).project({ "payee.refId": 1, totalAmount: 1 }).toArray();
  const already = new Map(existing.map((p) => [String(p.payee?.refId), p]));

  const now = new Date();
  const due = DUE_DATE ? new Date(DUE_DATE) : now;
  const docs = [];
  const badBranch = [];

  for (const r of candidates) {
    const emp = r._emp;
    const twin = (r._siblings || []).find((s) => already.has(String(s._id)));
    if (!already.has(String(emp._id)) && twin) {
      const p = already.get(String(twin._id));
      report.payablesSkipped.push({ row: r.row, employeeId: r.employeeId, name: r.name, toPay: r.toPay, reason: `already has payable — on duplicate record "${twin.name}" ${twin._id} (${p._id}, ${inr(p.totalAmount)})` });
      log.warn(`row ${r.row} ${r.name}: Nov payable already exists on duplicate record ${twin._id} — skipped`);
      continue;
    }
    const dup = already.get(String(emp._id));
    if (dup) {
      report.payablesSkipped.push({ row: r.row, employeeId: r.employeeId, name: r.name, toPay: r.toPay, reason: `already has a SALARY payable for ${monthName(PERIOD.month)} ${PERIOD.year} (${dup._id}, ${inr(dup.totalAmount)})` });
      continue;
    }

    let branch = emp.branch;
    if (!branch || !ALL_BRANCHES.includes(branch)) {
      if (branch) badBranch.push(`${emp.name} ("${branch}")`);
      branch = DEFAULT_BRANCH;
    }

    const amount = round2(r.toPay);
    const parts = [`${r.paidDays}/${r.paidDays + r.unpaidDays} paid days`, `gross ${inr(r.grossWages)}`, `earned ${inr(r.earned)}`];
    if (r.extras) parts.push(`extras +${inr(r.extras)}`);
    if (r.penalties) parts.push(`penalties −${inr(r.penalties)}`);
    if (r.otherDeductions) parts.push(`deductions −${inr(r.otherDeductions)}`);
    const remarks = `Salary ${monthName(PERIOD.month)} ${PERIOD.year} — ${parts.join(", ")} — Emp ID ${r.employeeId} — ${r.department}/${r.designation} — imported from ${SOURCE_FILE}`;

    docs.push({
      _id: new mongoose.Types.ObjectId(),
      payee: { kind: "EMPLOYEE", refId: emp._id instanceof mongoose.Types.ObjectId ? emp._id : oid(emp._id), label: emp.name || r.name },
      purpose: "SALARY",
      expenseCategory: "Salary",
      expenseSubType: "Salary",
      period: { month: PERIOD.month, year: PERIOD.year },
      totalAmount: amount,
      dueDate: due,
      branch,
      remarks,
      isCancelled: false,
      receipts: [],
      costAlreadyRecognised: false,
      excludeFromPnl: false,
      tdsLink: { role: null, linkedId: null },
      log: [{
        action: "Created",
        newValue: String(amount),
        note: `Bulk salary import — batch ${BATCH_ID}`,
        performedBy: { name: ACTOR.name, email: ACTOR.email },
        performedAt: now,
      }],
      createdBy: { ...ACTOR, date: now },
      uploadBatch: null,
      importBatch: BATCH_ID,
      createdAt: now,
      updatedAt: now,
      _row: r.row,
    });
  }

  if (badBranch.length) log.warn(`${badBranch.length} employee(s) have an invalid branch, using ${DEFAULT_BRANCH}: ${badBranch.join(", ")}`);

  const total = round2(docs.reduce((s, d) => s + d.totalAmount, 0));
  const byBranch = {};
  for (const d of docs) byBranch[d.branch] = round2((byBranch[d.branch] || 0) + d.totalAmount);

  log.info(`${docs.length} payable(s) to create — total ${inr(total)}`);
  log.info(`By branch: ${Object.entries(byBranch).map(([b, a]) => `${b} ${inr(a)}`).join("  |  ") || "-"}`);
  log.info(`${report.payablesSkipped.length} row(s) skipped`);
  const skipReasons = {};
  for (const s of report.payablesSkipped) {
    const k = s.reason.startsWith("already has") ? "already has payable" : s.reason;
    skipReasons[k] = (skipReasons[k] || 0) + 1;
  }
  Object.entries(skipReasons).forEach(([k, n]) => log.info(`   - ${k}: ${n}`));
  listSome(docs, (d) => `+ ${d.payee.label} — ${inr(d.totalAmount)} — ${d.branch}`);

  report.payablesCreated = docs.map((d) => ({ row: d._row, _id: String(d._id), name: d.payee.label, refId: String(d.payee.refId), amount: d.totalAmount, branch: d.branch }));
  report.totals = { payableCount: docs.length, payableAmount: total, byBranch };

  const toInsert = docs.map(({ _row, ...d }) => d);
  if (toInsert.length && COMMIT) {
    try {
      await Payables.insertMany(toInsert, { ordered: false });
      log.ok(`Inserted ${toInsert.length} payables totalling ${inr(total)}`);
    } catch (err) {
      const written = err?.result?.insertedCount ?? err?.insertedCount ?? 0;
      log.warn(`Inserted ${written}; ${(err.writeErrors || []).length} failed`);
      for (const we of err.writeErrors || []) {
        const d = toInsert[we.index] || {};
        report.payablesFailed.push({ name: d?.payee?.label, amount: d?.totalAmount, error: we.code === 11000 ? "duplicate payable for this employee/period" : (we.errmsg || we.message) });
      }
      if (!err.writeErrors) throw err;
    }
  } else if (toInsert.length) {
    log.warn("DRY RUN — nothing inserted");
  }
}

// ============================== CACHE ======================================
// Same thing src/app/api/payables/create/route.js does after a save, so the
// finance + owner dashboards show the new payables immediately.

async function invalidateCache() {
  const url = process.env.UPSTASH_REDIS_REST_URL, token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) { log.info("Redis cache not configured — skipping cache invalidation"); return; }
  try {
    const { Redis } = await import("@upstash/redis");
    const redis = new Redis({ url, token });
    const prefix = `ryan:${process.env.CACHE_VERSION || "v1"}:`;
    let removed = 0;
    for (const ns of ["finance", "owner"]) {
      let cursor = 0;
      do {
        const [next, keys] = await redis.scan(cursor, { match: `${prefix}${ns}:*`, count: 200 });
        cursor = Number(next);
        if (keys?.length) { await redis.del(...keys); removed += keys.length; }
      } while (cursor !== 0);
    }
    log.ok(`Cleared ${removed} cached finance/owner key(s)`);
  } catch (e) {
    log.warn(`Cache invalidation failed (${e.message}) — dashboards may show old numbers until the cache expires`);
  }
}

// ============================== REVERT =====================================

async function revert(Employees, Payables) {
  log.step(`REVERT — batch ${REVERT_ID}`);
  const pay = await Payables.countDocuments({ importBatch: REVERT_ID, isCancelled: { $ne: true } });
  const emp = await Employees.countDocuments({ importBatch: REVERT_ID });
  log.info(`${pay} active payable(s) and ${emp} created employee(s) carry this batch id`);
  log.info("Payables are CANCELLED (soft), not deleted. Created employees are deleted only if nothing else references them.");
  if (!COMMIT) { log.warn("DRY RUN — add --commit to actually revert"); return; }

  const now = new Date();
  const r1 = await Payables.updateMany(
    { importBatch: REVERT_ID, isCancelled: { $ne: true } },
    {
      $set: { isCancelled: true, updatedAt: now },
      $push: { log: { action: "Cancelled", note: `Import batch ${REVERT_ID} reverted`, performedBy: { name: ACTOR.name, email: ACTOR.email }, performedAt: now } },
    },
  );
  log.ok(`Cancelled ${r1.modifiedCount} payables`);

  let deleted = 0;
  for (const e of await Employees.find({ importBatch: REVERT_ID }).project({ _id: 1, name: 1 }).toArray()) {
    const other = await Payables.countDocuments({ "payee.refId": e._id, importBatch: { $ne: REVERT_ID } });
    if (other) { log.warn(`Kept ${e.name} — has ${other} payable(s) outside this batch`); continue; }
    await Employees.deleteOne({ _id: e._id });
    deleted++;
  }
  log.ok(`Deleted ${deleted} employees`);
  report.reverted = { payables: r1.modifiedCount, employees: deleted };
  await invalidateCache();
}

// ============================== MAIN =======================================

async function main() {
  log.head(`Salary payables — ${monthName(PERIOD.month)} ${PERIOD.year} — batch ${BATCH_ID}`);
  console.log(`  Mode: ${report.mode.toUpperCase()}${COMMIT ? "" : "   (add --commit to write)"}`);

  await mongoose.connect(MONGODB_URI);
  const db = mongoose.connection.db;
  const Employees = db.collection("employees");
  const Payables = db.collection("payables");

  try {
    if (REVERT_ID) {
      await revert(Employees, Payables);
    } else {
      validateConfig();
      await matchEmployees(Employees);
      await createMissingEmployees(Employees);
      await checkPeriodLock(db);
      await createPayables(Payables);
      if (COMMIT && report.payablesCreated.length) await invalidateCache();
    }

    log.head("Summary");
    if (!REVERT_ID) {
      console.log(`  Sheet rows          : ${ROWS.length}  (${inr(report.sheet.totalToPay)})`);
      console.log(`  Matched             : ${report.matched.length}`);
      console.log(`  Name mismatch (held): ${report.nameMismatch.length}`);
      console.log(`  Ambiguous           : ${report.ambiguous.length}`);
      console.log(`  Not in CRM          : ${report.unmatched.length}`);
      console.log(`  Employees created   : ${report.employeesCreated.length}`);
      console.log(`  Payables ${COMMIT ? "created " : "to create"}  : ${report.payablesCreated.length}  (${inr(report.totals?.payableAmount)})`);
      console.log(`  Payables skipped    : ${report.payablesSkipped.length}`);
      console.log(`  Payables failed     : ${report.payablesFailed.length}`);
    }
    console.log(`  Batch id            : ${BATCH_ID}`);
    if (COMMIT && !REVERT_ID && report.payablesCreated.length) {
      console.log(`\n  Undo with: node --env-file=.env.local scripts/import-salary-nov2026.mjs --revert=${BATCH_ID} --commit`);
    }
    writeReport();
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  log.err(err.stack || err.message);
  try { writeReport(); } catch {}
  process.exit(1);
});
