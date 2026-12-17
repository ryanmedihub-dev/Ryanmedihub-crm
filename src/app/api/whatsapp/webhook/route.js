import { NextResponse, after } from "next/server";
// entity: exempt — no user session — the sender's books come from the approver number lists (entitiesForNumber), checked against entityOfRow(expense)
import crypto from "crypto";
import connectDB from "@/lib/db";
import Transactions from "@/models/Transactions";
import Vendor from "@/models/Vendor";
import { cacheInvalidate } from "@/lib/cache";
import { ENTITIES, entityOfRow } from "@/lib/entities";
import { checkPeriodLock } from "@/lib/periodLock";
import { normalizePhone } from "@/lib/phone";
import { approverNumbersFor, entitiesForNumber, notifyOtherAdmins, sendWhatsAppText } from "@/lib/whatsapp";
import { handleOwnerMessage, routeMessages } from "@/lib/owner/ai/whatsappAgent";
import { whatsappDeps } from "@/lib/owner/ai/whatsappDeps";

// Owner assistant answers run after the 200 (after()), within this budget.
export const maxDuration = 120;

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  if (mode === "subscribe" && token === process.env.WA_VERIFY_TOKEN) {
    return new NextResponse(challenge, { status: 200 });
  }
  return new NextResponse("Forbidden", { status: 403 });
}

function verifySignature(rawBody, signatureHeader) {
  const appSecret = process.env.WA_APP_SECRET;
  if (!appSecret || !signatureHeader) return false;

  const expected =
    "sha256=" + crypto.createHmac("sha256", appSecret).update(rawBody).digest("hex");

  const receivedBuf = Buffer.from(signatureHeader);
  const expectedBuf = Buffer.from(expected);
  if (receivedBuf.length !== expectedBuf.length) return false;

  return crypto.timingSafeEqual(receivedBuf, expectedBuf);
}

async function handleApprovalButton(fromPhone, buttonId) {
  const senderBooks = entitiesForNumber(fromPhone);
  if (senderBooks.length === 0) return;

  const match = /^EXPAPPR:([a-fA-F0-9]{24}):(APPROVE|REJECT)$/.exec(buttonId || "");
  if (!match) return;

  const [, transactionId, actionRaw] = match;
  const newStatus = actionRaw === "APPROVE" ? "APPROVED" : "REJECTED";

  const pending = { _id: transactionId, transactionCategory: "EXPENSE", approvalStatus: "PENDING" };
  const expense = await Transactions.findOne(pending);
  if (!expense) {
    await sendWhatsAppText(fromPhone, "This expense has already been actioned.");
    return;
  }

  const books = entityOfRow(expense);
  if (!senderBooks.includes(books)) {
    await sendWhatsAppText(
      fromPhone,
      `This expense belongs to ${ENTITIES[books].label}'s books. Your number can't approve it.`,
    );
    return;
  }

  // Approving posts the expense, so its period must be open. Rejecting posts nothing.
  if (newStatus === "APPROVED") {
    const locked = await checkPeriodLock(expense);
    if (locked) {
      await sendWhatsAppText(fromPhone, locked);
      return;
    }
  }

  const approver = approverNumbersFor(books).find((n) => normalizePhone(n) === normalizePhone(fromPhone));

  // Filters on PENDING again: two approvers can tap at the same moment.
  const transaction = await Transactions.findOneAndUpdate(
    pending,
    {
      $set: {
        approvalStatus: newStatus,
        approvalActionBy: { phone: approver, date: new Date() },
      },
    },
    { returnDocument: 'after' },
  );

  if (!transaction) {
    await sendWhatsAppText(fromPhone, "This expense has already been actioned.");
    return;
  }

  if (newStatus === "APPROVED" && transaction.expenseGiver?.type === "VENDOR" && transaction.expenseGiver?.vendorId) {
    try {
      const vendorDoc = await Vendor.findById(transaction.expenseGiver.vendorId);
      if (vendorDoc) {
        const previousValue = vendorDoc.Transactions?.toString() || "null";
        vendorDoc.Transactions = transaction._id;
        vendorDoc.editors.push({
          name: "WhatsApp Approval",
          email: "",
          branch: transaction.branch,
          date: new Date(),
          updatedFields: [
            { name: "Transactions", previousValue, newValue: transaction._id.toString() },
          ],
        });
        await vendorDoc.save();
      }
    } catch (error) {
      console.error("Error linking vendor after expense approval:", error);
    }
  }

  await cacheInvalidate("finance", "owner");

  const payee = transaction.expenseGiver?.name || "N/A";
  const amountText = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(
    transaction.amount || 0,
  );
  const confirmText =
    newStatus === "APPROVED"
      ? `✅ Approved: ${amountText} expense (${transaction.expense || "N/A"}) for ${payee}.`
      : `❌ Rejected: ${amountText} expense (${transaction.expense || "N/A"}) for ${payee}.`;

  await sendWhatsAppText(fromPhone, confirmText);
  await notifyOtherAdmins(transaction, approver, newStatus);
}

export async function POST(req) {
  const rawBody = await req.text();
  const signature = req.headers.get("x-hub-signature-256");

  if (!verifySignature(rawBody, signature)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ received: true });
  }

  // Every message of the payload: approval buttons as before; owner numbers' messages go to the
  // owner assistant after the response (Meta retries slow webhooks); anything else is ignored.
  const routed = routeMessages(payload);
  for (const { kind, message } of routed) {
    if (kind !== "approval") continue;
    try {
      await connectDB();
      await handleApprovalButton(message.from, message.interactive.button_reply.id);
    } catch (error) {
      console.error("WhatsApp webhook processing error:", error);
    }
  }
  const owner = routed.filter((r) => r.kind === "owner").map((r) => r.message);
  if (owner.length) {
    after(async () => {
      await connectDB();
      const deps = whatsappDeps();
      for (const message of owner) await handleOwnerMessage(message, deps); // in order
    });
  }

  return NextResponse.json({ received: true });
}
