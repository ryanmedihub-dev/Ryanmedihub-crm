import test from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { winAnsiSafe, money, renderOfferLetterPdf } from "./offerLetterPdf.js";

test("winAnsiSafe", () => {
  assert.equal(winAnsiSafe("₹25,000"), "Rs.25,000");
  assert.equal(winAnsiSafe("“Priya’s” – offer"), "\"Priya's\" - offer");
  assert.equal(winAnsiSafe("नमस्ते Ana"), "?????? Ana");
  assert.equal(winAnsiSafe("Café • 50%"), "Café • 50%");
  assert.equal(winAnsiSafe(null), "");
});

test("money uses Indian grouping", () => {
  assert.equal(money(125000), "Rs. 1,25,000");
});

test("renders, and long additional terms flow onto page 2", async () => {
  const bytes = await renderOfferLetterPdf({
    name: "Priya Sharma ₹ नमस्ते", email: "priya@example.com", phone: "9876543210", employeeId: "RYN-014",
    designation: "Counsellor", branch: "Delhi", dateOfJoining: "2026-12-20", monthlySalary: 25000,
    reportingTo: "Branch Manager", probationMonths: 3, noticePeriodDays: 30, acceptBy: "2026-12-20",
    letterDate: "2026-12-13", refNo: "RMH/HR/OL/2026/RYN-014/v1",
    additionalTerms: "You will be eligible for incentives as per the incentive policy ₹. ".repeat(60),
  });
  const pdf = await PDFDocument.load(bytes);
  assert.ok(pdf.getPageCount() >= 2);
  if (process.env.OFFER_PDF_OUT) (await import("node:fs")).writeFileSync(process.env.OFFER_PDF_OUT, bytes);
});
