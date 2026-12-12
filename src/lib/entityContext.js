// Server-only entity context: which books (Ryan / La Dolce / combined) a request is scoped to.
import { cookies, headers } from "next/headers";
import { requireSession } from "@/lib/apiGuard";
import { accountEntitySync } from "@/lib/masterData";
import {
  CROSS_ENTITY_SETTLEMENT_ERROR, CUTOVER_DATE, ENTITIES, ENTITY, ENTITY_COOKIE, ENTITY_HEADER, defaultEntityFor,
  entityBranchFilter, entityOfRow, isMultiEntityUser, mergeBranchFilter, nextRow, parseEntity, rowAllowed, rowDate,
  sessionEntity, entityWriteBypassed, entryAccountUsable,
} from "@/lib/entities";

// Who, for the ENTITY_WRITE_ENFORCE=false warn line.
const who = (session) => ({ user: session?.user?.email || session?.user?.id || null, role: session?.user?.role });
const branchOf = (row) => (row && typeof row === "object" ? row.branch : row);

// Fixed-entity users: their own entity — the cookie is never trusted for them.
// super-admin / owner / Ryan admins (isMultiEntityUser): the switcher cookie, default ALL.
// NOTE: the NextAuth session callback already sets session.user.activeEntity with this same
// rule on every getServerSession(), so routes can just use sessionEntity(session).
export async function resolveActiveEntity(session) {
  const user = session?.user || {};
  if (!isMultiEntityUser(user)) return parseEntity(user.entity) || defaultEntityFor(user);
  const jar = await cookies();
  const chosen = parseEntity((await headers()).get(ENTITY_HEADER)) || parseEntity(jar.get(ENTITY_COOKIE)?.value);
  return chosen || ENTITY.ALL;
}

// Same contract as requireSession: { session } or { error }. Adds session.user.activeEntity.
export async function getScopedSession(allowedRoles) {
  const result = await requireSession(allowedRoles);
  if (result.error) return result;
  result.session.user.activeEntity = await resolveActiveEntity(result.session);
  return result;
}

// dateField: the collection's ENTITY_DATE_FIELD (entities.js).
export function scopedFilter(session, field = "branch", dateField = "date") {
  return entityBranchFilter(sessionEntity(session), field, dateField);
}

export function scopedMerge(session, filter, field = "branch", dateField = "date") {
  return mergeBranchFilter(sessionEntity(session), filter, field, dateField);
}

export class EntityError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "EntityError";
    this.status = status;
  }
}

// May this user see / touch an EXISTING document? `row` is the document: its branch, date and
// settlement links decide its books (entities.js entityOfRow). Use it to answer 404 for documents
// outside the active books (never leak that they exist). Fixed users: their own entity.
// super-admin / owner: whatever the switcher shows (ALL = everything).
export function canAccessRow(session, row) {
  return rowAllowed(sessionEntity(session), row);
}

// Route-friendly form of assertWritableBranch: null when every row is writable, otherwise the
// 403 message. Each route wraps it in its own error JSON shape. rows: { branch, date, … } — an
// entry dated before the cutover is a Ryan entry; a bare branch string = an entry dated now.
export function writeDenied(session, ...rows) {
  try {
    for (const r of rows) assertWritableBranch(session, r);
    return null;
  } catch (e) {
    if (e instanceof EntityError) {
      if (entityWriteBypassed("writeDenied", { ...who(session), branch: rows.map(branchOf).join(",") })) return null;
      return e.message;
    }
    throw e;
  }
}

// A write that settles / links an existing document (receipt against a receivable, payment
// against a payable, advance against a payable …). Returns null or { status, error }:
// 404 when the user can't see the existing doc, 403 when they can't write the entry,
// 400 when the two sit in different books (applies to super-admin too).
// doc: the settled document. entry: { branch, date } of the settling entry. The entry takes the
// document's books (a December Mumbai payment against a November Mumbai payable is Ryan's); it is
// refused when its own branch + date can't belong to those books.
export function settlementDenied(session, { doc, entry, notFound = "Not found" }) {
  const denied = settlementCheck(session, doc, entry, notFound);
  if (denied && entityWriteBypassed("settlementDenied", { ...who(session), branch: `${doc?.branch}->${entry?.branch}` })) return null;
  return denied;
}
function settlementCheck(session, doc, entry, notFound) {
  if (!canAccessRow(session, doc)) return { status: 404, error: notFound };
  const row = { ...entry, settles: doc };
  const denied = writeDenied(session, row);
  if (denied) return { status: 403, error: denied };
  if (entityOfRow(row) !== entityOfRow(doc)) return { status: 400, error: CROSS_ENTITY_SETTLEMENT_ERROR };
  return null;
}

// Multi-entity users may write any row (the row decides its entity).
// Fixed users may only write rows of their own entity.
export function assertWritableBranch(session, row) {
  const user = session?.user || {};
  if (isMultiEntityUser(user)) return;
  const own = parseEntity(user.entity) || defaultEntityFor(user);
  if (rowAllowed(own, row)) return;
  const other = own === ENTITY.LADOLCE ? ENTITY.RYAN : ENTITY.LADOLCE;
  const name = (e) => (e === ENTITY.LADOLCE ? `${ENTITIES.LADOLCE.label} (${ENTITIES.LADOLCE.branches.join(", ")})` : ENTITIES.RYAN.label);
  throw new EntityError(
    403,
    `This entry belongs to ${name(other)}. Your account can only record ${ENTITIES[own].label} entries.`,
  );
}

// A money movement may only use an account of its books (or a SHARED one; La Dolce also the Ryan
// loan accounts in LADOLCE_USABLE_RYAN_ACCOUNTS). row: { branch, date, settles? } — its books are
// entityOfRow(row). Before the cutover every account was Ryan's, so a row dated before it is never
// refused. null when allowed (or no account, e.g. non-cash methods), else the 400 message.
export function accountDenied(account, row) {
  if (!account) return null;
  const date = rowDate(row);
  if (date != null && new Date(date).getTime() < CUTOVER_DATE.getTime()) return null;
  const tag = accountEntitySync(account);
  const books = entityOfRow(row);
  if (entryAccountUsable(account, tag, books)) return null;
  if (entityWriteBypassed("accountDenied", { branch: branchOf(row), account })) return null;
  return `${account} is a ${ENTITIES[tag]?.label || tag} account; this entry belongs to ${ENTITIES[books].label}.`;
}

// Edits (bypassed through accountDenied when ENTITY_WRITE_ENFORCE=false): only re-check the account
// when the account, branch or date actually changes, so editing e.g. the amount of an already
// mis-routed legacy row is not blocked (PHASE0 D2).
export function accountChangeDenied(existing, { account, branch, date } = {}) {
  const nextAccount = account !== undefined ? account : existing.furtherMode ?? existing.account;
  const next = nextRow(existing, { branch: branch || undefined, date: date || undefined });
  const prevAccount = existing.furtherMode ?? existing.account;
  const sameDate = new Date(rowDate(next) ?? 0).getTime() === new Date(rowDate(existing) ?? 0).getTime();
  if (nextAccount === prevAccount && next.branch === existing.branch && sameDate) return null;
  return accountDenied(nextAccount, next);
}

// Close book / period writes are per books. Fixed users: their own. super-admin / owner: the
// switcher; the Combined (ALL) view is read-only for the close book.
export const CLOSE_BOOK_NEEDS_ENTITY = "Choose Ryan Medihub or La Dolce to close books — the Combined view is read-only for the close book.";
export function closeBookEntity(session) {
  const entity = sessionEntity(session);
  return entity === ENTITY.ALL ? { error: CLOSE_BOOK_NEEDS_ENTITY } : { entity };
}
