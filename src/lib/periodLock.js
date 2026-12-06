import AccountPeriod, { isOpeningSeed, periodEntityMatch, periodEntityOf } from "@/models/AccountPeriod";
import { accountsForEntitySync, accountsSync } from "@/lib/masterData";
import { ENTITY, entityOfRow, nextRow, periodBooksOf } from "@/lib/entities";

// Period lock per books (entity). A close covers one account of one entity's books
// (AccountPeriod.entity; rows from before the field existed count as RYAN).
//
// Which books a lock check is for:
//   • transaction / object with a `branch` (null = company-level → RYAN) → entityOfRow(obj): dated
//     before the cutover → RYAN, else the branch's books (settlements follow their document)
//   • no `branch` at all (unknown)                                         → ALL: a close of either
//     books blocks (conservative — callers should pass the branch)
//   • Bajaj / Fibe rows, any branch → RYAN (entities.js periodBooksOf: they're Ryan's accounts)

const fmt = (d) =>
  new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });

const lockEntityOf = (obj) => (obj && obj.branch !== undefined ? entityOfRow(obj) : ENTITY.ALL);
const accountsOf = (entity) => (entity === ENTITY.ALL ? accountsSync() : accountsForEntitySync(entity));

async function closedPeriodsCovering(account, date, entity) {
  const rows = await AccountPeriod.find({
    account,
    branch: null,
    isClosed: true,
    periodStart: { $lte: new Date(date) },
    periodEnd: { $gte: new Date(date) },
    ...periodEntityMatch(entity),
  }).lean();
  return rows.filter((p) => !isOpeningSeed(p));
}

const closedMessage = (account, p) =>
  `${account} is closed for ${fmt(p.periodStart)} – ${fmt(p.periodEnd)}. Reopen that period to change this transaction.`;
const allClosedMessage = (p, n) =>
  `The books are closed for ${fmt(p.periodStart)} – ${fmt(p.periodEnd)} across all ${n} accounts. Reopen the period to change this transaction.`;

async function blockReasonFor(account, date, entity) {
  if (!date) return null;

  if (account && accountsSync().includes(account)) {
    const [closed] = await closedPeriodsCovering(account, date, periodBooksOf(account, entity));
    return closed ? closedMessage(account, closed) : null;
  }

  // No account (obligations etc.): blocked only when every account of these books is closed.
  const accounts = accountsOf(entity);
  const perAccount = await Promise.all(
    accounts.map(async (a) => ({ account: a, closed: (await closedPeriodsCovering(a, date, entity))[0] })),
  );
  if (perAccount.length && perAccount.every((r) => r.closed)) {
    return allClosedMessage(perAccount[0].closed, accounts.length);
  }
  return null;
}

// entity (optional): only that entity's closes. Omit for every closed period (rows keep their
// entity so blockReasonFromSnapshot can tell them apart).
export async function loadClosedPeriodSnapshot(entity = ENTITY.ALL) {
  const rows = await AccountPeriod.find({ branch: null, isClosed: true, ...periodEntityMatch(entity) }).lean();
  return rows.filter((p) => !isOpeningSeed(p));
}

function coveringFromSnapshot(snapshot, account, date, entity) {
  const t = new Date(date).getTime();
  return snapshot.find(
    (p) =>
      p.account === account &&
      (entity === ENTITY.ALL || !entity || periodEntityOf(p) === entity) &&
      new Date(p.periodStart).getTime() <= t &&
      new Date(p.periodEnd).getTime() >= t,
  );
}

// entity: books of the row being checked (RYAN | LADOLCE), or ALL / omitted for "either books".
export function blockReasonFromSnapshot(snapshot, account, date, entity = ENTITY.ALL) {
  if (!date) return null;

  if (account && accountsSync().includes(account)) {
    const closed = coveringFromSnapshot(snapshot, account, date, periodBooksOf(account, entity));
    return closed ? closedMessage(account, closed) : null;
  }

  const accounts = accountsOf(entity);
  const perAccount = accounts.map((a) => coveringFromSnapshot(snapshot, a, date, entity));
  if (perAccount.length && perAccount.every(Boolean)) return allClosedMessage(perAccount[0], accounts.length);
  return null;
}

// transaction: { furtherMode, date, branch } (a Transactions doc works). next: the edit, if any —
// a change of date, account OR branch (possibly into the other books) checks the target too.
export async function checkPeriodLock(transaction, next = null) {
  if (!transaction) return null;

  const currentEntity = lockEntityOf(transaction);
  const checks = [{ account: transaction.furtherMode, date: transaction.date, entity: currentEntity, side: "current" }];

  if (next) {
    const nextDate = next.date !== undefined && next.date !== null ? next.date : transaction.date;
    const nextAccount =
      next.furtherMode !== undefined && next.furtherMode !== null ? next.furtherMode : transaction.furtherMode;
    const nextEntity =
      transaction.branch === undefined && (next.branch === undefined || next.branch === null)
        ? currentEntity
        : entityOfRow(nextRow(transaction, { branch: next.branch ?? undefined, date: nextDate }));
    const movedDate = new Date(nextDate).getTime() !== new Date(transaction.date).getTime();
    const movedAccount = nextAccount !== transaction.furtherMode;
    if (movedDate || movedAccount || nextEntity !== currentEntity) {
      checks.push({ account: nextAccount, date: nextDate, entity: nextEntity, side: "target" });
    }
  }

  for (const c of checks) {
    const reason = await blockReasonFor(c.account, c.date, c.entity);
    if (reason) {
      return c.side === "target" ? `That change would move this transaction into a closed period. ${reason}` : reason;
    }
  }
  return null;
}

export async function periodLockResponse(transaction, next = null) {
  const reason = await checkPeriodLock(transaction, next);
  if (!reason) return null;
  return { status: 423, body: { success: false, error: reason, periodLocked: true } };
}
