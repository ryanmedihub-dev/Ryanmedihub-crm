// Server-only entity context: which books (Ryan / La Dolce / combined) a request is scoped to.
import { cookies } from "next/headers";
import { requireSession } from "@/lib/apiGuard";
import { accountEntitySync } from "@/lib/masterData";
import {
  CROSS_ENTITY_SETTLEMENT_ERROR, ENTITIES, ENTITY, ENTITY_COOKIE, branchAllowed, defaultEntityFor,
  entityBranchFilter, entityOfBranch, isMultiEntityRole, mergeBranchFilter, parseEntity, sameEntity, sessionEntity,
  entityWriteBypassed, entryAccountUsable,
} from "@/lib/entities";

// Who, for the ENTITY_WRITE_ENFORCE=false warn line.
const who = (session) => ({ user: session?.user?.email || session?.user?.id || null, role: session?.user?.role });

// Fixed-entity users: their own entity — the cookie is never trusted for them.
// super-admin / owner: the switcher cookie, default ALL.
// NOTE: the NextAuth session callback already sets session.user.activeEntity with this same
// rule on every getServerSession(), so routes can just use sessionEntity(session).
export async function resolveActiveEntity(session) {
  const user = session?.user || {};
  if (!isMultiEntityRole(user.role)) return parseEntity(user.entity) || defaultEntityFor(user);
  const jar = await cookies();
  const chosen = parseEntity(jar.get(ENTITY_COOKIE)?.value);
  return chosen || ENTITY.ALL;
}

// Same contract as requireSession: { session } or { error }. Adds session.user.activeEntity.
export async function getScopedSession(allowedRoles) {
  const result = await requireSession(allowedRoles);
  if (result.error) return result;
  result.session.user.activeEntity = await resolveActiveEntity(result.session);
  return result;
}

export function scopedFilter(session, field = "branch") {
  return entityBranchFilter(sessionEntity(session), field);
}

export function scopedMerge(session, filter, field = "branch") {
  return mergeBranchFilter(sessionEntity(session), filter, field);
}

export class EntityError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "EntityError";
    this.status = status;
  }
}

// May this user see / touch an EXISTING document on `branch`? Use it to answer 404 for
// documents outside the active books (never leak that they exist). Fixed users: their own
// entity. super-admin / owner: whatever the switcher shows (ALL = everything).
export function canAccessBranch(session, branch) {
  return branchAllowed(sessionEntity(session), branch);
}

// Route-friendly form of assertWritableBranch: null when every branch is writable,
// otherwise the 403 message. Each route wraps it in its own error JSON shape.
export function writeDenied(session, ...branches) {
  try {
    for (const b of branches) assertWritableBranch(session, b);
    return null;
  } catch (e) {
    if (e instanceof EntityError) {
      if (entityWriteBypassed("writeDenied", { ...who(session), branch: branches.join(",") })) return null;
      return e.message;
    }
    throw e;
  }
}

// A write that settles / links an existing document (receipt against a receivable, payment
// against a payable, advance against a payable …). Returns null or { status, error }:
// 404 when the user can't see the existing doc, 403 when they can't write the new entry's
// branch, 400 when the two sit in different books (applies to super-admin too).
export function settlementDenied(session, { docBranch, entryBranch, notFound = "Not found" }) {
  const denied = settlementCheck(session, docBranch, entryBranch, notFound);
  if (denied && entityWriteBypassed("settlementDenied", { ...who(session), branch: `${docBranch}->${entryBranch}` })) return null;
  return denied;
}
function settlementCheck(session, docBranch, entryBranch, notFound) {
  if (!canAccessBranch(session, docBranch)) return { status: 404, error: notFound };
  const denied = writeDenied(session, entryBranch);
  if (denied) return { status: 403, error: denied };
  if (!sameEntity(docBranch, entryBranch)) return { status: 400, error: CROSS_ENTITY_SETTLEMENT_ERROR };
  return null;
}

// Multi-entity users may write any branch (the document's branch decides its entity).
// Fixed users may only write branches of their own entity.
export function assertWritableBranch(session, branch) {
  const user = session?.user || {};
  if (isMultiEntityRole(user.role)) return;
  const own = parseEntity(user.entity) || defaultEntityFor(user);
  if (branchAllowed(own, branch)) return;
  const other = own === ENTITY.LADOLCE ? ENTITY.RYAN : ENTITY.LADOLCE;
  const name = (e) => (e === ENTITY.LADOLCE ? `${ENTITIES.LADOLCE.label} (${ENTITIES.LADOLCE.branches.join(", ")})` : ENTITIES.RYAN.label);
  throw new EntityError(
    403,
    `This entry belongs to ${name(other)}. Your account can only record ${ENTITIES[own].label} entries.`,
  );
}

// A money movement on `branch` may only use an account of that branch's books (or a SHARED one;
// La Dolce also the Ryan loan accounts in LADOLCE_USABLE_RYAN_ACCOUNTS).
// null when allowed (or when there is no account, e.g. non-cash methods), else the 400 message.
export function accountDenied(account, branch) {
  if (!account) return null;
  const tag = accountEntitySync(account);
  const books = entityOfBranch(branch);
  if (entryAccountUsable(account, tag, books)) return null;
  if (entityWriteBypassed("accountDenied", { branch, account })) return null;
  return `${account} is a ${ENTITIES[tag]?.label || tag} account; this entry belongs to ${ENTITIES[books].label}.`;
}

// Edits (bypassed through accountDenied when ENTITY_WRITE_ENFORCE=false): only re-check the account when the account or the branch actually changes, so editing
// e.g. the amount of an already mis-routed legacy row is not blocked (PHASE0 D2).
export function accountChangeDenied(existing, { account, branch } = {}) {
  const nextAccount = account !== undefined ? account : existing.furtherMode ?? existing.account;
  const nextBranch = branch || existing.branch;
  const prevAccount = existing.furtherMode ?? existing.account;
  if (nextAccount === prevAccount && nextBranch === existing.branch) return null;
  return accountDenied(nextAccount, nextBranch);
}

// Close book / period writes are per books. Fixed users: their own. super-admin / owner: the
// switcher; the Combined (ALL) view is read-only for the close book.
export const CLOSE_BOOK_NEEDS_ENTITY = "Choose Ryan Medihub or La Dolce to close books — the Combined view is read-only for the close book.";
export function closeBookEntity(session) {
  const entity = sessionEntity(session);
  return entity === ENTITY.ALL ? { error: CLOSE_BOOK_NEEDS_ENTITY } : { entity };
}
