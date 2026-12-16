// Marketing rules that need no database: lead → patient credit, lead-date parsing, upload row
// checks, spend upsert. Pure functions, used by the server and by marketing.test.mjs.
import { normalizePhone } from "../phone.js";

const DAY = 86_400_000;
const time = (d) => new Date(d).getTime();

/*
 * Which lead gets the credit for a patient. leads: [{ id, phone, leadDate }], patients:
 * [{ id, phone, createdAt }] (phone = normalised). Per phone, the earliest-created patient counts.
 * The credited lead is the most recent one dated on or before the patient was created.
 * Returns Map(leadId → { patientId, credited, alreadyPatient }):
 *   credited: this lead brought the patient; alreadyPatient: the lead came after the patient
 *   existed (shown, no credit). Leads for a phone with no patient are absent from the map.
 */
export function creditLeads(leads, patients) {
  const first = new Map();
  for (const p of patients) {
    if (!p.phone) continue;
    const had = first.get(p.phone);
    if (!had || time(p.createdAt) < time(had.createdAt)) first.set(p.phone, p);
  }
  const byPhone = new Map();
  for (const l of leads) {
    if (!first.has(l.phone)) continue;
    (byPhone.get(l.phone) || byPhone.set(l.phone, []).get(l.phone)).push(l);
  }
  const out = new Map();
  for (const [phone, list] of byPhone) {
    const p = first.get(phone);
    const before = list.filter((l) => time(l.leadDate) <= time(p.createdAt));
    const winner = before.reduce((best, l) => (!best || time(l.leadDate) > time(best.leadDate) ? l : best), null);
    for (const l of list) out.set(l.id, { patientId: p.id, credited: l === winner, alreadyPatient: time(l.leadDate) > time(p.createdAt) });
  }
  return out;
}

// Lead date from a sheet: Date, Excel serial, dd/mm/yyyy (or dd-mm-yyyy), yyyy-mm-dd. IST day → Date at IST midnight.
export function parseLeadDate(value) {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const atIst = (y, m, d) => {
    const dt = new Date(Date.UTC(y, m - 1, d) - 5.5 * 3_600_000);
    const check = new Date(dt.getTime() + 5.5 * 3_600_000);
    return check.getUTCFullYear() === y && check.getUTCMonth() === m - 1 && check.getUTCDate() === d ? dt : null;
  };
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : atIst(value.getFullYear(), value.getMonth() + 1, value.getDate());
  const s = String(value).trim();
  if (/^\d{5}(\.\d+)?$/.test(s)) { // Excel serial (days since 1899-12-30)
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * DAY);
    return atIst(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return atIst(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
  if (m) return atIst(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  return null;
}

export const LEAD_HEADERS = ["Name", "Phone", "Email", "City", "Lead date", "Platform lead id"];
export const MAX_LEAD_ROWS = 20_000;
const pick = (row, header) => {
  const key = Object.keys(row).find((k) => k.trim().toLowerCase() === header.toLowerCase());
  return key === undefined ? "" : String(row[key] ?? "").trim();
};

/*
 * Checks sheet rows for one campaign. existingPhones: phones already uploaded for it.
 * Each result: { rowNumber, status: "new" | "duplicateInFile" | "exists" | "invalid", errors, warnings, lead }.
 * Extra columns go to lead.extraDetails. A blank lead date becomes today (warning).
 */
export function checkLeadRows(rows, { existingPhones = new Set(), today = new Date() } = {}) {
  const seen = new Set();
  const known = new Set(LEAD_HEADERS.map((h) => h.toLowerCase()));
  return rows.map((row, i) => {
    const errors = [], warnings = [];
    const rawPhone = pick(row, "Phone");
    const phone = normalizePhone(rawPhone);
    if (!phone || phone.length !== 10) errors.push(rawPhone ? `Phone "${rawPhone}" is not a 10-digit number` : "Phone is missing");
    const dateText = pick(row, "Lead date");
    let leadDate = parseLeadDate(row[Object.keys(row).find((k) => k.trim().toLowerCase() === "lead date")] ?? dateText);
    if (!dateText) { leadDate = parseLeadDate(today); warnings.push("No lead date: today used"); }
    else if (!leadDate) errors.push(`Lead date "${dateText}" not understood (use dd/mm/yyyy)`);
    else if (leadDate.getTime() > today.getTime() + DAY) errors.push("Lead date is in the future");
    const email = pick(row, "Email").toLowerCase();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) warnings.push(`Email "${email}" looks wrong: kept`);
    let status = "new";
    if (errors.length) status = "invalid";
    else if (seen.has(phone)) status = "duplicateInFile";
    else if (existingPhones.has(phone)) status = "exists";
    if (phone && !errors.length) seen.add(phone);
    const extraDetails = Object.entries(row).filter(([k, v]) => !known.has(k.trim().toLowerCase()) && String(v ?? "").trim() !== "" && !k.startsWith("__")).map(([label, value]) => ({ label: label.trim(), value: String(value).trim().slice(0, 500) }));
    return {
      rowNumber: i + 2, status, errors, warnings,
      lead: { name: pick(row, "Name").slice(0, 200), phone: rawPhone, phoneNormalized: phone, email, city: pick(row, "City").slice(0, 100), leadDate, platformLeadId: pick(row, "Platform lead id").slice(0, 100), extraDetails },
    };
  });
}

/*
 * Daily spend save: one row per (IST day, campaign). existing: that day's rows [{ _id, campaignId }];
 * entries: [{ campaignId, amount, clicks }]. Returns { updates: [{ _id, entry }], inserts: [entry],
 * removes: [_id] } — an entry with no amount removes that day's row. Extra rows for the same
 * campaign/day (from older data) are removed so one remains.
 */
export function planSpend(existing, entries) {
  const byCampaign = new Map();
  const removes = [];
  for (const r of existing) {
    const k = String(r.campaignId);
    if (byCampaign.has(k)) removes.push(r._id); else byCampaign.set(k, r);
  }
  const updates = [], inserts = [];
  for (const e of entries) {
    const row = byCampaign.get(String(e.campaignId));
    const blank = e.amount === null || e.amount === undefined || e.amount === "";
    if (blank) { if (row) removes.push(row._id); continue; }
    if (row) updates.push({ _id: row._id, entry: e }); else inserts.push(e);
  }
  return { updates, inserts, removes };
}

// Spend ÷ leads etc. null when the divisor is 0.
export const ratio = (a, b) => (b ? Math.round((a / b) * 100) / 100 : null);
