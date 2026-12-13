// HR email templates: pure functions → { subject, html, text }.
// Email-client safe: table layout, inline styles, 600px, no external CSS or background images.
import { HR_COMPANY, HR_BRAND as B } from "@/constants/hrCompany";
import { HR_DOCUMENT_GROUPS, docMeta } from "@/constants/hrDocuments";
import { appBaseUrl } from "@/lib/hrMail";

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

export const esc = (v) =>
  String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const firstName = (name) => String(name || "").trim().split(/\s+/)[0] || "there";

const fmtDate = (d) =>
  d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }) : "";

const p = (html) => `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:${B.text};">${html}</p>`;
const muted = (html) => `<p style="margin:0 0 16px;font-size:13px;line-height:1.6;color:${B.muted};">${html}</p>`;

function button(href, label) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;"><tr>
<td style="background:${B.blue};border-radius:8px;"><a href="${esc(href)}" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:16px;font-weight:600;color:#ffffff;text-decoration:none;">${esc(label)}</a></td>
</tr></table>`;
}

function header() {
  const brand = HR_COMPANY.logoPath
    ? `<img src="${esc(appBaseUrl() + HR_COMPANY.logoPath)}" height="40" alt="${esc(HR_COMPANY.brandName)}" style="display:block;height:40px;border:0;">`
    : `<div style="font-size:22px;font-weight:600;color:${B.blue};">${esc(HR_COMPANY.brandName)}</div>
<div style="font-size:12px;color:${B.muted};margin-top:2px;">Human Resources</div>`;
  return `<tr><td style="padding:28px 32px 16px;border-bottom:2px solid ${B.blue};">${brand}</td></tr>`;
}

function footer() {
  const lines = [HR_COMPANY.legalName, ...HR_COMPANY.addressLines, HR_COMPANY.email].map(esc).join("<br>");
  return `<tr><td style="padding:20px 32px 28px;border-top:1px solid ${B.border};font-size:12px;line-height:1.6;color:${B.muted};">
${lines}<br><br>This is an automated message from ${esc(HR_COMPANY.brandName)} HR.</td></tr>`;
}

function layout(bodyHtml) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:${B.canvas};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${B.canvas};"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:#ffffff;border:1px solid ${B.border};border-radius:12px;font-family:${FONT};">
${header()}
<tr><td style="padding:28px 32px 12px;">${bodyHtml}</td></tr>
${footer()}
</table></td></tr></table></body></html>`;
}

const textFooter = () =>
  `\n--\n${[HR_COMPANY.legalName, ...HR_COMPANY.addressLines, HR_COMPANY.email].join("\n")}\nThis is an automated message from ${HR_COMPANY.brandName} HR.`;

const helpHtml = () => muted(`Questions? Reply to this email or write to <a href="mailto:${esc(HR_COMPANY.email)}" style="color:${B.blue};">${esc(HR_COMPANY.email)}</a>.`);

/** documents: [{ key, label?, required? }] → grouped list (required only). */
function groupedDocs(documents = []) {
  const docs = documents.filter((d) => d.required !== false).map((d) => ({ ...docMeta(d.key), ...d, group: docMeta(d.key)?.group || "Other" }));
  const groups = [...HR_DOCUMENT_GROUPS, "Other"].map((g) => [g, docs.filter((d) => d.group === g)]).filter(([, list]) => list.length);
  const html = groups.map(([g, list]) =>
    `<div style="margin:0 0 12px;"><div style="font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;color:${B.muted};margin-bottom:4px;">${esc(g)}</div>
<ul style="margin:0;padding-left:20px;font-size:15px;line-height:1.7;color:${B.text};">${list.map((d) => `<li>${esc(d.label)}</li>`).join("")}</ul></div>`).join("");
  const text = groups.map(([g, list]) => `${g}:\n${list.map((d) => `  - ${d.label}`).join("\n")}`).join("\n");
  return { html: `<div style="background:${B.blueTint};border:1px solid ${B.border};border-radius:8px;padding:16px 20px;margin:0 0 20px;">${html}</div>`, text };
}

export function selectionEmail({ name, position, link, expiresAt, documents, variant }) {
  const fn = firstName(name);
  const docs = groupedDocs(documents);
  if (variant === "existing") return existingStaffEmail({ fn, link, expiresAt, docs });
  const pos = position ? ` for the position of <strong>${esc(position)}</strong>` : "";
  const html = layout(
    p(`Dear ${esc(fn)},`) +
    p(`Congratulations! We are pleased to let you know that you have been selected${pos} at ${esc(HR_COMPANY.brandName)}.`) +
    p("As the next step, please upload the following documents:") +
    docs.html +
    button(link, "Upload your documents") +
    muted(`This secure link is personal to you and expires on ${esc(fmtDate(expiresAt))}. Please do not share it.`) +
    p("Your formal offer letter will be shared once your documents are received.") +
    helpHtml(),
  );
  const text = `Dear ${fn},

Congratulations! You have been selected${position ? ` for the position of ${position}` : ""} at ${HR_COMPANY.brandName}.

As the next step, please upload the following documents:
${docs.text}

Upload your documents: ${link}

This secure link is personal to you and expires on ${fmtDate(expiresAt)}. Please do not share it.
Your formal offer letter will be shared once your documents are received.

Questions? Write to ${HR_COMPANY.email}.${textFooter()}`;
  return { subject: `Congratulations, ${fn} — you've been selected at ${HR_COMPANY.brandName}`, html, text };
}

// Same link + list, for staff who joined before onboarding existed.
function existingStaffEmail({ fn, link, expiresAt, docs }) {
  const html = layout(
    p(`Dear ${esc(fn)},`) +
    p("We are updating our employee records. Please upload your joining documents:") +
    docs.html +
    button(link, "Upload your documents") +
    muted(`This secure link is personal to you and expires on ${esc(fmtDate(expiresAt))}. Please do not share it.`) +
    helpHtml(),
  );
  const text = `Dear ${fn},

We are updating our employee records. Please upload your joining documents:
${docs.text}

Upload your documents: ${link}

This secure link is personal to you and expires on ${fmtDate(expiresAt)}. Please do not share it.${textFooter()}`;
  return { subject: `Please upload your joining documents — ${HR_COMPANY.brandName}`, html, text };
}

/** pendingDocs: [{ label }], rejectedDocs: [{ label, rejectReason }] */
export function reminderEmail({ name, link, expiresAt, pendingDocs = [], rejectedDocs = [] }) {
  const fn = firstName(name);
  const list = (items, withReason) =>
    `<ul style="margin:0 0 20px;padding-left:20px;font-size:15px;line-height:1.7;color:${B.text};">${items.map((d) =>
      `<li>${esc(d.label)}${withReason && d.rejectReason ? ` <span style="color:${B.muted};">— ${esc(d.rejectReason)}</span>` : ""}</li>`).join("")}</ul>`;
  const html = layout(
    p(`Dear ${esc(fn)},`) +
    p("This is a reminder to complete your onboarding documents with us.") +
    (rejectedDocs.length ? p("<strong>Please re-upload these documents:</strong>") + list(rejectedDocs, true) : "") +
    (pendingDocs.length ? p("<strong>Still to upload:</strong>") + list(pendingDocs, false) : "") +
    button(link, "Upload your documents") +
    muted(`This secure link is personal to you and expires on ${esc(fmtDate(expiresAt))}.`) +
    helpHtml(),
  );
  const tl = (items, withReason) => items.map((d) => `  - ${d.label}${withReason && d.rejectReason ? ` — ${d.rejectReason}` : ""}`).join("\n");
  const text = `Dear ${fn},

This is a reminder to complete your onboarding documents with us.
${rejectedDocs.length ? `\nPlease re-upload these documents:\n${tl(rejectedDocs, true)}\n` : ""}${pendingDocs.length ? `\nStill to upload:\n${tl(pendingDocs, false)}\n` : ""}
Upload your documents: ${link}
This link expires on ${fmtDate(expiresAt)}.${textFooter()}`;
  return { subject: `Reminder: your documents for ${HR_COMPANY.brandName}`, html, text };
}

export function docsReceivedHrEmail({ name, position, profileUrl }) {
  const who = `${name || "A candidate"}${position ? ` (${position})` : ""}`;
  const html = layout(
    p(`<strong>${esc(who)}</strong> has uploaded all required onboarding documents.`) +
    p("Please review and verify them, then create the employee profile.") +
    button(profileUrl, "Review profile"),
  );
  const text = `${who} has uploaded all required onboarding documents.\nPlease review and verify them, then create the employee profile.\n\nReview profile: ${profileUrl}${textFooter()}`;
  return { subject: `Documents received — ${name || "candidate"}`, html, text };
}

export function offerLetterEmail({ name, designation, dateOfJoining, acceptBy }) {
  const fn = firstName(name);
  const role = designation ? ` for the position of <strong>${esc(designation)}</strong>` : "";
  const html = layout(
    p(`Dear ${esc(fn)},`) +
    p(`Please find attached your offer letter${role} at ${esc(HR_COMPANY.brandName)}.`) +
    (dateOfJoining ? p(`Your date of joining is <strong>${esc(fmtDate(dateOfJoining))}</strong>.`) : "") +
    p(`Please read it carefully and reply to this email to confirm your acceptance${acceptBy ? ` by <strong>${esc(fmtDate(acceptBy))}</strong>` : ""}.`) +
    p("We look forward to welcoming you to the team.") +
    p(`Warm regards,<br>${esc(HR_COMPANY.signatoryTitle)}<br>${esc(HR_COMPANY.brandName)}`),
  );
  const text = `Dear ${fn},

Please find attached your offer letter${designation ? ` for the position of ${designation}` : ""} at ${HR_COMPANY.brandName}.
${dateOfJoining ? `Your date of joining is ${fmtDate(dateOfJoining)}.\n` : ""}
Please read it carefully and reply to this email to confirm your acceptance${acceptBy ? ` by ${fmtDate(acceptBy)}` : ""}.

We look forward to welcoming you to the team.

Warm regards,
${HR_COMPANY.signatoryTitle}
${HR_COMPANY.brandName}${textFooter()}`;
  return { subject: `Your offer letter from ${HR_COMPANY.brandName}`, html, text };
}
