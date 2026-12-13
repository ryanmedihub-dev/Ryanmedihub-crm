// Offer letter PDF on the Ryan Medihub letterhead (server only). pdf-lib + standard fonts.
// Relative imports on purpose: offerLetterPdf.test.mjs runs this under plain node.
import fs from "node:fs/promises";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { HR_COMPANY, HR_BRAND } from "../constants/hrCompany.js";

const W = 595.28;
const H = 841.89;
const M = 56;
const CONTENT_W = W - 2 * M;
const TOP = H - 118; // first content line under the letterhead
const BOTTOM = 72; // keep clear of the footer

const hex = (h) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
const C = { blue: hex(HR_BRAND.blue), text: hex(HR_BRAND.text), muted: hex(HR_BRAND.muted), border: hex(HR_BRAND.border), tint: hex(HR_BRAND.blueTint) };

// WinAnsi (cp1252) printable set beyond Latin-1: what the standard fonts can encode.
const WIN_ANSI_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");
const REPLACE = { "\u20b9": "Rs.", "\u2018": "'", "\u2019": "'", "\u201a": ",", "\u201c": '"', "\u201d": '"', "\u2013": "-", "\u2014": "-", "\u2026": "...", "\u00a0": " ", "\u202f": " ", "\u2009": " ", "\t": " ", "\u2192": "->", "\u2713": "v" };

/** Replaces anything the standard PDF fonts can't draw. Newlines are kept. */
export function winAnsiSafe(str) {
  let out = "";
  for (const ch of String(str ?? "")) {
    if (REPLACE[ch] !== undefined) out += REPLACE[ch];
    else if (ch === "\n") out += ch;
    else {
      const c = ch.codePointAt(0);
      out += (c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || WIN_ANSI_EXTRA.has(ch) ? ch : "?";
    }
  }
  return out;
}

export const money = (n) => `Rs. ${Math.round(Number(n) || 0).toLocaleString("en-IN")}`;
const longDate = (d) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }) : "-");

async function loadLogo(doc) {
  if (!HR_COMPANY.logoPath) return null;
  try {
    const bytes = await fs.readFile(path.join(process.cwd(), "public", HR_COMPANY.logoPath));
    return await doc.embedPng(bytes);
  } catch (err) {
    console.error("[offerLetterPdf] logo unavailable, using wordmark:", err?.message || err);
    return null;
  }
}

/** Greedy word wrap over mixed-font segments → lines of [{ text, font }] runs. */
function wrapRich(segments, size, width) {
  const words = [];
  for (const { text, font } of segments) {
    winAnsiSafe(text).split(/(\n)/).forEach((part) => {
      if (part === "\n") return words.push({ br: true });
      part.split(/ +/).filter(Boolean).forEach((w) => words.push({ text: w, font }));
    });
  }
  const lines = [[]];
  let lineW = 0;
  for (const w of words) {
    if (w.br) { lines.push([]); lineW = 0; continue; }
    const ww = w.font.widthOfTextAtSize(w.text, size);
    const space = lines.at(-1).length ? w.font.widthOfTextAtSize(" ", size) : 0;
    if (lineW + space + ww > width && lines.at(-1).length) {
      lines.push([]);
      lineW = 0;
    }
    const line = lines.at(-1);
    lineW += (line.length ? space : 0) + ww;
    line.push(w);
  }
  return lines;
}

export async function renderOfferLetterPdf(s) {
  const doc = await PDFDocument.create();
  const reg = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ital = await doc.embedFont(StandardFonts.HelveticaOblique);
  const logo = await loadLogo(doc);
  doc.setTitle(winAnsiSafe(`Offer Letter — ${s.name}`));
  doc.setAuthor("Ryan Medihub HR");
  doc.setCreator("Ryan Medihub CRM");

  const text = (page, str, x, y, { size = 10, font = reg, color = C.text } = {}) =>
    page.drawText(winAnsiSafe(str), { x, y, size, font, color });
  const textRight = (page, str, xRight, y, opts = {}) => {
    const t = winAnsiSafe(str);
    text(page, t, xRight - (opts.font || reg).widthOfTextAtSize(t, opts.size || 10), y, opts);
  };

  function letterhead(page) {
    if (logo) {
      const h = 40;
      page.drawImage(logo, { x: M, y: H - 52 - h / 2, width: (logo.width / logo.height) * h, height: h });
    } else {
      text(page, HR_COMPANY.brandName, M, H - 58, { size: 20, font: bold, color: C.blue });
      text(page, "Human Resources", M, H - 72, { size: 8.5, color: C.muted });
    }
    const right = [...HR_COMPANY.addressLines, HR_COMPANY.phone, HR_COMPANY.email, HR_COMPANY.website].filter(Boolean);
    right.forEach((l, i) => textRight(page, l, W - M, H - 44 - i * 11, { size: 8.5, color: C.muted }));
    const ruleY = Math.min(H - 88, H - 44 - right.length * 11 - 6);
    page.drawLine({ start: { x: M, y: ruleY }, end: { x: W - M, y: ruleY }, thickness: 1.5, color: C.blue });
  }

  const cur = { page: null, y: 0 };
  const newPage = () => {
    cur.page = doc.addPage([W, H]);
    letterhead(cur.page);
    cur.y = TOP;
  };
  const ensure = (h) => { if (cur.y - h < BOTTOM) newPage(); };

  /** Paragraph of mixed-font segments; wraps and breaks pages line by line. */
  function para(segments, { size = 10, lh = 14.5, x = M, width = CONTENT_W, after = 9 } = {}) {
    for (const line of wrapRich(segments, size, width)) {
      ensure(lh);
      let cx = x;
      line.forEach((w, i) => {
        if (i) cx += w.font.widthOfTextAtSize(" ", size);
        cur.page.drawText(w.text, { x: cx, y: cur.y - size, size, font: w.font, color: C.text });
        cx += w.font.widthOfTextAtSize(w.text, size);
      });
      cur.y -= lh;
    }
    cur.y -= after;
  }

  newPage();
  const p = cur.page;

  // Date + ref (right), confidentiality, addressee
  textRight(p, `Date: ${longDate(s.letterDate)}`, W - M, cur.y - 10, { size: 9.5 });
  textRight(p, `Ref: ${s.refNo || "-"}`, W - M, cur.y - 24, { size: 9.5, color: C.muted });
  text(p, "STRICTLY PRIVATE & CONFIDENTIAL", M, cur.y - 10, { size: 8, font: bold, color: C.muted });
  cur.y -= 44;
  text(p, s.name, M, cur.y - 10, { size: 11, font: bold });
  cur.y -= 15;
  for (const l of [s.email, s.phone].filter(Boolean)) {
    text(p, l, M, cur.y - 10, { size: 9.5, color: C.muted });
    cur.y -= 13;
  }
  cur.y -= 18;

  const title = "OFFER OF EMPLOYMENT";
  text(p, title, (W - bold.widthOfTextAtSize(title, 14)) / 2, cur.y - 14, { size: 14, font: bold, color: C.blue });
  cur.y -= 36;

  const first = String(s.name || "").trim().split(/\s+/)[0] || "Candidate";
  para([{ text: `Dear ${first},`, font: reg }]);
  para([
    { text: "We are pleased to offer you the position of ", font: reg },
    { text: s.designation || "-", font: bold },
    { text: ` at ${HR_COMPANY.brandName}${s.branch ? `, ${s.branch}` : ""}, on the terms set out below.`, font: reg },
  ], { after: 14 });

  // Terms table
  const annual = Number(s.annualCtc) > 0 ? Number(s.annualCtc) : (Number(s.monthlySalary) || 0) * 12;
  const rows = [
    ["Designation", s.designation],
    ["Employee ID", s.employeeId],
    ["Place of posting", s.branch ? `${HR_COMPANY.brandName}, ${s.branch}` : ""],
    ["Date of joining", longDate(s.dateOfJoining)],
    ["Reporting to", s.reportingTo],
    ["Monthly gross salary", money(s.monthlySalary)],
    ["Annual CTC", money(annual)],
    ["Probation period", `${s.probationMonths ?? HR_COMPANY.probationMonths} months`],
    ["Working hours", s.workingHours || HR_COMPANY.workingHours],
    ["Notice period", `${s.noticePeriodDays ?? HR_COMPANY.noticePeriodDays} days (after confirmation)`],
  ];
  const LABEL_W = 160;
  const PAD = 6;
  for (const [label, value] of rows) {
    const lines = wrapRich([{ text: value || "-", font: reg }], 9.5, CONTENT_W - LABEL_W - 2 * PAD);
    const rowH = Math.max(1, lines.length) * 13 + 2 * PAD - 2;
    ensure(rowH);
    const y0 = cur.y - rowH;
    cur.page.drawRectangle({ x: M, y: y0, width: LABEL_W, height: rowH, color: C.tint, borderColor: C.border, borderWidth: 0.5 });
    cur.page.drawRectangle({ x: M + LABEL_W, y: y0, width: CONTENT_W - LABEL_W, height: rowH, borderColor: C.border, borderWidth: 0.5 });
    text(cur.page, label, M + PAD, cur.y - PAD - 9, { size: 9.5, font: bold });
    lines.forEach((line, i) => text(cur.page, line.map((w) => w.text).join(" "), M + LABEL_W + PAD, cur.y - PAD - 9 - i * 13, { size: 9.5 }));
    cur.y = y0;
  }
  cur.y -= 18;

  // Clauses
  const probation = s.probationMonths ?? HR_COMPANY.probationMonths;
  const notice = s.noticePeriodDays ?? HR_COMPANY.noticePeriodDays;
  const clauses = [
    ["Probation.", `You will be on probation for ${probation} months from your date of joining, after which your employment will be confirmed subject to satisfactory performance.`],
    ["Compensation.", "Your salary will be paid monthly and is subject to applicable statutory deductions. Salary details are confidential and must not be shared."],
    ["Working hours and leave.", "Your working hours, weekly offs and leave entitlement will be as per company policy, applied uniformly to all staff."],
    ["Confidentiality.", "You will keep all patient information and the clinic's business information strictly confidential, during and after your employment."],
    ["Notice.", `After confirmation, either side may end the employment by giving ${notice} days' notice in writing or salary in lieu of notice.`],
    ["Documents.", "This offer is made on the basis of the documents and information you have submitted. Any misrepresentation may lead to withdrawal of this offer or termination of employment."],
  ];
  if (String(s.additionalTerms || "").trim()) clauses.push(["Additional terms.", String(s.additionalTerms).trim()]);
  clauses.forEach(([head, body], i) => {
    ensure(15);
    text(cur.page, `${i + 1}.`, M, cur.y - 10, { size: 10, font: bold });
    para([{ text: `${head} `, font: bold }, { text: body, font: reg }], { x: M + 18, width: CONTENT_W - 18, after: 6 });
  });
  cur.y -= 8;

  para([
    { text: "Please confirm your acceptance by replying to ", font: reg },
    { text: HR_COMPANY.email, font: bold },
    { text: s.acceptBy ? ` by ${longDate(s.acceptBy)}.` : ".", font: reg },
    { text: " We look forward to welcoming you to the team.", font: reg },
  ], { after: 14 });

  // Signature
  ensure(80);
  text(cur.page, "Warm regards,", M, cur.y - 10);
  cur.y -= 52;
  text(cur.page, HR_COMPANY.signatoryName, M, cur.y - 10, { font: bold });
  text(cur.page, HR_COMPANY.signatoryTitle, M, cur.y - 24, { size: 9.5, color: C.muted });
  text(cur.page, HR_COMPANY.brandName, M, cur.y - 37, { size: 9.5, color: C.muted });
  cur.y -= 60;

  // Acceptance box
  const BOX_H = 92;
  ensure(BOX_H + 8);
  const by = cur.y - BOX_H;
  cur.page.drawRectangle({ x: M, y: by, width: CONTENT_W, height: BOX_H, borderColor: C.border, borderWidth: 0.75 });
  text(cur.page, "ACCEPTANCE", M + 12, cur.y - 18, { size: 8, font: bold, color: C.muted });
  text(cur.page, "I accept the offer on the terms stated above.", M + 12, cur.y - 34, { size: 9.5, font: ital });
  const blanks = [["Signature", M + 12], ["Name", M + 12 + CONTENT_W / 3], ["Date", M + 12 + (2 * CONTENT_W) / 3]];
  for (const [label, x] of blanks) {
    cur.page.drawLine({ start: { x, y: by + 24 }, end: { x: x + CONTENT_W / 3 - 30, y: by + 24 }, thickness: 0.5, color: C.muted });
    text(cur.page, label, x, by + 12, { size: 8, color: C.muted });
  }

  // Footer with page numbers, once the page count is known
  const pages = doc.getPages();
  pages.forEach((pg, i) => {
    pg.drawLine({ start: { x: M, y: 50 }, end: { x: W - M, y: 50 }, thickness: 0.5, color: C.border });
    text(pg, `${HR_COMPANY.legalName} · ${HR_COMPANY.email}`, M, 36, { size: 8, color: C.muted });
    textRight(pg, `Page ${i + 1} of ${pages.length}`, W - M, 36, { size: 8, color: C.muted });
  });

  return doc.save();
}
