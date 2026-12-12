import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import nodemailer from "nodemailer";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";

const ALLOWED_ROLES = ["admin", "super-admin"];
const MAX_BYTES = 15 * 1024 * 1024;
const REPORT_TO = "caankit@phmgindia.com";

// Mails the matched cash book Excel (built in the browser) to the company inbox.
export async function POST(request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!ALLOWED_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden — admin access required" }, { status: 403 });
  }
  const to = REPORT_TO;

  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) {
    return NextResponse.json({ error: "Email is not set up on the server (SMTP settings missing)" }, { status: 500 });
  }

  const { filename, base64, date, company } = await request.json().catch(() => ({}));
  const who = String(company || "").replace(/[^\w .-]/g, "").slice(0, 40) || "Company";
  if (typeof base64 !== "string" || !base64 || base64.length > MAX_BYTES) {
    return NextResponse.json({ error: "Invalid report file" }, { status: 400 });
  }
  const safeName = String(filename || "Cash_Book.xlsx").replace(/[^\w.-]/g, "_").slice(0, 120);

  try {
    const port = Number(SMTP_PORT) || 465;
    await nodemailer
      .createTransport({ host: SMTP_HOST, port, secure: port === 465, auth: { user: SMTP_USER, pass: SMTP_PASS } })
      .sendMail({
        from: SMTP_FROM || SMTP_USER,
        to,
        subject: `${who} Cash Book report — ${date || "previous day"} (matched)`,
        text: `The ${who} cash book for ${date || "the previous day"} matched the close book. The Excel report is attached.`,
        attachments: [{ filename: safeName.endsWith(".xlsx") ? safeName : `${safeName}.xlsx`, content: base64, encoding: "base64" }],
      });
    return NextResponse.json({ success: true, to });
  } catch (error) {
    console.error("Cash book email failed:", error);
    return NextResponse.json({ error: "Failed to send email" }, { status: 500 });
  }
}
