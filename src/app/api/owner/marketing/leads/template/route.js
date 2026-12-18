// Blank lead upload sheet.
import * as XLSX from "xlsx";
import { LEAD_HEADERS } from "@/lib/owner/marketing";
import { ownerRoute } from "@/lib/owner/route";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

export const GET = ownerRoute(() => {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([LEAD_HEADERS, ["Example Name", "9876543210", "name@example.com", "Delhi", "15/12/2026", ""]]);
  ws["!cols"] = LEAD_HEADERS.map(() => ({ wch: 20 }));
  XLSX.utils.book_append_sheet(wb, ws, "Leads");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ["How to fill"], ["Phone is required (10 digits; +91 / 0 / spaces are fine)."], ["Lead date: dd/mm/yyyy. Blank = the upload day."],
    ["Any other column you add (e.g. Budget, Ad name) is kept with the lead."], ["Delete the example row before uploading."],
  ]), "Instructions");
  const body = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  return new Response(body, { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": 'attachment; filename="campaign-leads-template.xlsx"' } });
}, { cacheTtl: 0 });
