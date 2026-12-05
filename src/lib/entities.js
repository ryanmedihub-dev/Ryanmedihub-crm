// Entity (books) separation: Ryan Medihub vs La Dolce (Mumbai).
// The entity of a finance document is DERIVED from its branch — there is no stored
// entity on documents. Every entity filter in the app must come from this file.
// Server + client safe: no mongoose / next-auth imports.
import { ALL_BRANCHES } from "./branches.js";
import { ACCOUNT_ENTITY } from "../constants/bankRouting.js";
import { METHOD_ENTITY } from "../constants/paymentMethods.js";

export const ENTITY = { RYAN: "RYAN", LADOLCE: "LADOLCE", ALL: "ALL" };

export const ENTITIES = {
  RYAN: { key: "RYAN", label: "Ryan Medihub" },
  LADOLCE: { key: "LADOLCE", label: "La Dolce", branches: ["Mumbai"] },
};

export const LADOLCE_BRANCHES = ENTITIES.LADOLCE.branches;
export const ENTITY_COOKIE = "crm_entity";

export function parseEntity(value) {
  const v = typeof value === "string" ? value.trim().toUpperCase() : "";
  return v in ENTITY ? v : null;
}

export function entityOfBranch(branch) {
  return LADOLCE_BRANCHES.includes(branch) ? ENTITY.LADOLCE : ENTITY.RYAN;
}

export function branchesOfEntity(entity) {
  if (entity === ENTITY.LADOLCE) return [...LADOLCE_BRANCHES];
  if (entity === ENTITY.RYAN) return ALL_BRANCHES.filter((b) => !LADOLCE_BRANCHES.includes(b));
  return [...ALL_BRANCHES];
}

export function branchAllowed(entity, branch) {
  if (entity === ENTITY.ALL) return true;
  return entityOfBranch(branch) === entity;
}

// True when both branches belong to the same books. Used for settlements: a Mumbai receipt
// can never settle a Ryan receivable, whoever records it.
export function sameEntity(branchA, branchB) {
  return entityOfBranch(branchA) === entityOfBranch(branchB);
}

export const CROSS_ENTITY_SETTLEMENT_ERROR =
  "Ryan Medihub and La Dolce keep separate books — an entry on one can't settle a document on the other.";

// ── Accounts / payment methods ──────────────────────────────────────────────
// Master-data ACCOUNT / PAYMENT_METHOD rows carry entity RYAN | LADOLCE | SHARED. A row with no
// entity falls back to ACCOUNT_ENTITY / METHOD_ENTITY (the defaults the migration writes).
export const SHARED = "SHARED";
export const ACCOUNT_ENTITIES = ["RYAN", "LADOLCE", "SHARED"];

export function accountEntityTag(name, stored) {
  return stored || ACCOUNT_ENTITY[name] || ENTITY.RYAN;
}
export function methodEntityTag(value, stored) {
  return stored || METHOD_ENTITY[value] || SHARED;
}
// Can books `entity` (RYAN | LADOLCE | ALL) use an account / method tagged `tag`?
export function tagUsableBy(tag, entity) {
  return !entity || entity === ENTITY.ALL || tag === SHARED || tag === entity;
}

// Ryan accounts usable by La Dolce entries: the loan financiers. They stay Ryan's books — their
// balance, ledger and close book hold rows from EVERY branch and show only in the Ryan and
// Combined views — while a Mumbai sale paid through them is still La Dolce revenue. The Mumbai
// money on them is inter-company (lib/interCompany.js). No other Ryan account is usable by La Dolce.
export const LADOLCE_USABLE_RYAN_ACCOUNTS = ["Bajaj Loan", "Fibe Loan"];
export const isLadolceUsableRyanAccount = (account) => LADOLCE_USABLE_RYAN_ACCOUNTS.includes(account);

// May an entry of books `books` post to `account` (tagged `tag`)? Own / SHARED, plus the list above for La Dolce.
export function entryAccountUsable(account, tag, books) {
  return tagUsableBy(tag, books) || (books === ENTITY.LADOLCE && isLadolceUsableRyanAccount(account));
}

// Pseudo-entity with no branches: mergeBranchFilter(NO_ROWS, …) matches nothing.
export const NO_ROWS = "NONE";
// Whose branch filter applies to the rows of `account` when books `entity` compute its balance /
// ledger: the list above → every branch for Ryan / Combined, none for La Dolce.
export function accountRowsEntity(account, entity) {
  if (!isLadolceUsableRyanAccount(account) || entity === NO_ROWS) return entity;
  return entity === ENTITY.LADOLCE ? NO_ROWS : ENTITY.ALL;
}
// Books whose closed periods lock a row on `account`: the list above follows Ryan's, any branch.
export function periodBooksOf(account, entity) {
  return isLadolceUsableRyanAccount(account) ? ENTITY.RYAN : entity;
}

// HOTFIX emergency switch: ENTITY_WRITE_ENFORCE="false" turns the entity WRITE checks
// (entityContext writeDenied / accountDenied / settlementDenied) into a logged allow.
// Read filters and the period lock never look at it. Returns true when the check is bypassed.
export function entityWriteBypassed(rule, { user, role, branch, account, route } = {}) {
  if (process.env.ENTITY_WRITE_ENFORCE !== "false") return false;
  console.warn(JSON.stringify({
    entityWriteBypass: true, rule, user: user ?? null, role: role ?? null,
    branch: branch ?? null, account: account ?? null, route: route ?? null,
  }));
  return true;
}

export function isMultiEntityRole(role) {
  return role === "super-admin" || role === "owner";
}

export function defaultEntityFor({ role, branch } = {}) {
  return isMultiEntityRole(role) ? ENTITY.ALL : entityOfBranch(branch);
}

// The entity a request should be scoped to. activeEntity is set by getScopedSession
// (entityContext.js); entity comes from the JWT; the last fallback covers tokens
// minted before User.entity existed.
export function sessionEntity(session) {
  const u = session?.user || {};
  return parseEntity(u.activeEntity) || parseEntity(u.entity) || defaultEntityFor(u);
}

// RYAN uses $nin so docs with a null / missing branch stay on the Ryan side.
export function entityBranchFilter(entity, field = "branch") {
  if (entity === NO_ROWS) return { [field]: { $in: [] } };
  if (entity === ENTITY.LADOLCE) return { [field]: { $in: [...LADOLCE_BRANCHES] } };
  if (entity === ENTITY.RYAN) return { [field]: { $nin: [...LADOLCE_BRANCHES] } };
  return {};
}

// Narrows a filter a route already built (resolveBranchFilter, ?branch= …) to an entity.
// Other keys of the existing filter are kept. `field` is a flat (possibly dotted) key.
export function mergeBranchFilter(entity, existingFilter = {}, field = "branch") {
  const base = { ...(existingFilter || {}) };
  if (entity !== ENTITY.LADOLCE && entity !== ENTITY.RYAN && entity !== NO_ROWS) return base;
  if (!(field in base)) return { ...base, ...entityBranchFilter(entity, field) };

  const cur = base[field];
  if (cur === null || typeof cur === "string") {
    base[field] = branchAllowed(entity, cur) ? cur : { $in: [] };
    return base;
  }
  if (cur && typeof cur === "object" && Object.keys(cur).length === 1 && Array.isArray(cur.$in)) {
    base[field] = { $in: cur.$in.filter((b) => branchAllowed(entity, b)) };
    return base;
  }
  // Any other operator shape: AND it with the entity filter rather than rewriting it.
  const { [field]: _drop, ...rest } = base;
  return { ...rest, $and: [...(rest.$and || []), { [field]: cur }, entityBranchFilter(entity, field)] };
}
