// HR mailer (server only). Sends from the hr@ryanmedihub.com mailbox via HR_SMTP_*.
// Deliberately no fallback to the generic SMTP_* vars: those belong to another mailbox.
import nodemailer from "nodemailer";

const DEFAULT_FROM = "Ryan Medihub HR <hr@ryanmedihub.com>";
const REPLY_TO = "hr@ryanmedihub.com";

let transporter = null;

function getTransporter() {
  const { HR_SMTP_HOST, HR_SMTP_PORT, HR_SMTP_USER, HR_SMTP_PASS } = process.env;
  if (!HR_SMTP_HOST || !HR_SMTP_USER || !HR_SMTP_PASS) return null;
  if (!transporter) {
    const port = Number(HR_SMTP_PORT) || 465;
    transporter = nodemailer.createTransport({
      host: HR_SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: HR_SMTP_USER, pass: HR_SMTP_PASS },
    });
  }
  return transporter;
}

/** → { ok, messageId, error }. Never throws. */
export async function sendHrMail({ to, subject, html, text, attachments }) {
  const t = getTransporter();
  if (!t) return { ok: false, error: "HR email is not set up on the server (HR_SMTP_* missing)" };
  try {
    const info = await t.sendMail({
      from: process.env.HR_MAIL_FROM || DEFAULT_FROM,
      replyTo: REPLY_TO,
      to, subject, html, text, attachments,
    });
    return { ok: true, messageId: info.messageId };
  } catch (err) {
    console.error("[hrMail] send failed:", err?.message || err);
    return { ok: false, error: err?.message || "Failed to send email" };
  }
}

export function appBaseUrl() {
  return (process.env.APP_BASE_URL || process.env.NEXTAUTH_URL || "").replace(/\/+$/, "");
}
