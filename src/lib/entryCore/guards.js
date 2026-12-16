// entity: exempt — books enforced through lib/entryCore/preflight.js (booksDenied, preflightRevenue, preflightExpense)
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { getEntryType } from "@/lib/entryEngine/registry";
import { transactionShapeForType } from "@/lib/entryEngine/derive";
import { COLLAB_BRANCHES } from "@/lib/branches";
import { canWriteTransaction, writeForbidden } from "@/lib/transactionPermissions";
import { backDateDenied, booksDenied, periodDenied, preflightExpense, preflightRevenue } from "@/lib/entryCore/preflight";

export class GuardError extends Error {
  constructor(status, body) {
    super(body?.error || "Blocked");
    this.status = status;
    this.body = body;
  }
}

const recentSubmits = new Map();
const DUPLICATE_WINDOW_MS = 15_000;

function pruneRecentSubmits(now) {
  for (const [key, ts] of recentSubmits) {
    if (now - ts > DUPLICATE_WINDOW_MS) recentSubmits.delete(key);
  }
}

function block(denied) {
  if (!denied) return;
  const { error, status, periodLocked, body } = denied;
  throw new GuardError(status, body || { error, ...(periodLocked ? { periodLocked } : {}) });
}

export async function runGuards({ typeKey, draft, idempotencyKey }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) throw new GuardError(401, { error: "Unauthorized" });

  const def = getEntryType(typeKey);
  if (!def) throw new GuardError(400, { error: `Unknown entry type "${typeKey}"` });
  if (!def.roles.includes(session.user.role)) {
    throw new GuardError(403, { error: "Forbidden — your role can't record this entry type" });
  }

  const userBranch = session.user.branch;
  if (draft?.branch && userBranch && userBranch !== "All" && !["admin", "super-admin"].includes(session.user.role)) {
    if (userBranch === "Collab") {
      if (!COLLAB_BRANCHES.includes(draft.branch)) {
        throw new GuardError(403, { error: `Your session is scoped to collab branches; "${draft.branch}" isn't one.` });
      }
    } else if (draft.branch !== userBranch) {
      throw new GuardError(403, { error: `Your session is scoped to ${userBranch}; you can't record an entry for ${draft.branch}.` });
    }
  }

  if (def.endpoint?.startsWith("/api/transactions/")) {
    // Same permission check and preflight as the transactions/*/create routes.
    const forbidden = canWriteTransaction(session.user, "create", {
      ...transactionShapeForType(typeKey),
      branch: draft?.branch,
      payableId: draft?.payableId,
      expenseGiver: typeKey === "expense.vendor" ? { type: draft?.vendor ? "VENDOR" : "MANUAL" } : undefined,
    });
    if (forbidden) throw new GuardError(403, writeForbidden(forbidden));
    const payload = {
      branch: draft?.branch,
      date: draft?.date,
      method: draft?.method,
      furtherMode: draft?.routing?.furtherMode || draft?.furtherMode,
      payableId: draft?.payableId,
    };
    block(await (def.group === "Revenue" ? preflightRevenue : preflightExpense)({ session, payload }));
  } else {
    const date = draft?.date ? new Date(draft.date) : new Date();
    // Entity (books) check. Collab entries always land on a collab city → Ryan. The entry's date
    // and settlement links decide its books too (entities.js entityOfRow).
    const row = {
      branch: typeKey.startsWith("collab.") ? COLLAB_BRANCHES[0] : draft?.branch || session.user.branch,
      date,
      payableId: draft?.payableId,
      receivableId: draft?.receivableId,
    };
    // A loan-settlement contra's books follow its source transaction: createContra checks its accounts.
    const accounts = draft?.sourceTransactionId
      ? []
      : [draft?.routing?.furtherMode, draft?.furtherMode, draft?.account, draft?.fromAccount, draft?.toAccount];
    block(booksDenied(session, row, ...accounts));
    block(await periodDenied({
      furtherMode: draft?.routing?.furtherMode || draft?.account || draft?.fromAccount || null,
      date,
      branch: draft?.branch || session.user.branch,
    }));
    block(backDateDenied(session, date));
  }

  if (idempotencyKey) {
    const now = Date.now();
    pruneRecentSubmits(now);
    if (recentSubmits.has(idempotencyKey)) {
      throw new GuardError(409, {
        error: "This looks like a duplicate submission of the same entry — reload and check before retrying.",
      });
    }
    recentSubmits.set(idempotencyKey, now);
  }

  return { session };
}
