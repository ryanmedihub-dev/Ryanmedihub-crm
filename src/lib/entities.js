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
// Per-request override of the cookie (same trust: honoured only for multi-entity users), so one
// action can read the other books without switching the whole app — e.g. the cash book email.
export const ENTITY_HEADER = "x-crm-books";

export function parseEntity(value) {
  const v = typeof value === "string" ? value.trim().toUpperCase() : "";
  return v in ENTITY ? v : null;
}

export function entityOfBranch(branch) {
  return LADOLCE_BRANCHES.includes(branch) ? ENTITY.LADOLCE : ENTITY.RYAN;
}

// Branches whose rows can belong to these books. Ryan: every branch — La Dolce's branches hold
// Ryan's rows dated before the cutover (ENTITY_CUTOVER). Queries per branch must still apply
// mergeBranchFilter for the date split.
export function branchesOfEntity(entity) {
  if (entity === ENTITY.LADOLCE) return [...LADOLCE_BRANCHES];
  return [...ALL_BRANCHES];
}

export function branchAllowed(entity, branch) {
  if (entity === ENTITY.LADOLCE) return LADOLCE_BRANCHES.includes(branch);
  return true;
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

// Users who get the books switcher and may write both books: super-admin / owner, plus any
// admin not tied to La Dolce (the Ryan admins). A La Dolce admin keeps La Dolce only.
export function isMultiEntityUser(user = {}) {
  if (isMultiEntityRole(user.role)) return true;
  if (user.role !== "admin") return false;
  return (parseEntity(user.entity) || entityOfBranch(user.branch)) !== ENTITY.LADOLCE;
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

// ── Cutover ─────────────────────────────────────────────────────────────────
// The split applies only to rows dated on/after 1 Dec 2026 (start of day IST). Everything dated
// before is Ryan's, exactly as before the split — whatever its branch or account.
export const ENTITY_CUTOVER = "2026-12-01";
export const CUTOVER_DATE = new Date(`${ENTITY_CUTOVER}T00:00:00.000+05:30`);

// The field that dates each collection's documents — the cutover is read off it. Pass it as
// `dateField` to entityBranchFilter / mergeBranchFilter (default "date").
export const ENTITY_DATE_FIELD = {
  Transactions: "date",
  AccountTransfer: "date",
  Advance: "date",
  Borrowing: "date",
  SuspenseEntry: "date",
  // No date of their own: raised when created (timestamps). dueDate / period describe the
  // obligation, not when it entered the books.
  Payable: "createdAt",
  Receivable: "createdAt",
  // A close belongs to the books of the day it starts; La Dolce's periods start at the cutover.
  AccountPeriod: "periodStart",
  // Patient counts (dashboard tiles) follow the books by the date the tile counts on: the visit
  // (appointments / visited / converted) or the surgery (surgeries). Payout rows: their own date.
  Patient: "personal.visitDate",
  PatientSurgery: "surgery.surgeryDate",
  PatientIncentive: "incentives.date",
};

// Settlements follow the document they settle. A La Dolce-branch row dated on/after the cutover
// that settles a LEGACY La Dolce-branch document (dated before the cutover — so a Ryan document)
// is Ryan's: e.g. a December Mumbai payment against a November Mumbai payable. The link fields,
// across collections, that point at a settled payable / receivable / advance (advanceSettlementIds
// holds ids of advance.settlements entries).
export const SETTLEMENT_LINK_FIELDS = [
  "payableId", "receivableId", "settlement.linkedPayableId", "settlement.linkedReceivableId",
  "receivableAllocations.receivableId", "settlesPayableId", "settlements.payableId", "settlesReceivableId",
  "advanceSettlementIds",
];
// Loaded on the server by lib/legacySettlements.js (dbConnect); empty on the client. On globalThis
// so every bundled copy of this module sees the same sets.
//   docIds — legacy payables / receivables / advances (+ legacy advances' settlement entries)
//   rowIds — the rows dated on/after the cutover, on a La Dolce branch, that settle a legacy
//            document (any collection, incl. contras whose source transaction is legacy).
//            Filters key off these _ids.
const legacy = (globalThis.__ladolceLegacy ||= { docIds: new Set(), rowIds: [], rowIdSet: new Set() });
export function setLegacySettlements({ docIds = [], rowIds = [] } = {}) {
  legacy.docIds = new Set(docIds.map(String));
  legacy.rowIds = [...rowIds];
  legacy.rowIdSet = new Set(legacy.rowIds.map(String));
}
export const legacySettlementCounts = () => ({ docs: legacy.docIds.size, rows: legacy.rowIds.length });
const idsOf = (v) => (v == null ? [] : Array.isArray(v) ? v.flatMap(idsOf) : [String(v)]);
const getPath = (obj, path) =>
  path.split(".").reduce((o, k) => (o == null ? o : Array.isArray(o) ? o.map((x) => x?.[k]) : o[k]), obj);
const isBefore = (d) => d != null && new Date(d).getTime() < CUTOVER_DATE.getTime();
export const rowDate = (row) => row?.date ?? row?.createdAt ?? null;

// A La Dolce-branch document dated before the cutover (so Ryan's).
export function isLegacyDocument(doc) {
  return !!doc && LADOLCE_BRANCHES.includes(doc.branch) && isBefore(rowDate(doc));
}
function settlesLegacy(row) {
  if (row._id != null && legacy.rowIdSet.has(String(row._id))) return true;
  if ([].concat(row.settles || []).some(isLegacyDocument)) return true;
  return legacy.docIds.size > 0 && SETTLEMENT_LINK_FIELDS.some((f) => idsOf(getPath(row, f)).some((id) => legacy.docIds.has(id)));
}

// THE entity of a finance row { branch, date | createdAt, …link fields, settles? }: dated before
// the cutover → Ryan; on a La Dolce branch and settling a legacy document → Ryan; otherwise its
// branch's books. A row with no date is a new entry dated now; a bare branch string too.
// `settles`: the document(s) a new entry settles.
export function entityOfRow(row) {
  if (row == null || typeof row !== "object") return entityOfBranch(row ?? null);
  if (isBefore(rowDate(row))) return ENTITY.RYAN;
  if (LADOLCE_BRANCHES.includes(row.branch) && settlesLegacy(row)) return ENTITY.RYAN;
  return entityOfBranch(row.branch);
}
// Projection (mongoose .select) carrying every field entityOfRow reads.
export const ENTITY_ROW_FIELDS = ["branch", "date", "createdAt", ...SETTLEMENT_LINK_FIELDS].join(" ");
export const rowAllowed = (entity, row) => entity === ENTITY.ALL || entityOfRow(row) === entity;
// An existing document with edits applied (mongoose doc or plain object); undefined edits keep the value.
export function nextRow(doc, changes = {}) {
  const plain = typeof doc?.toObject === "function" ? doc.toObject() : { ...(doc || {}) };
  for (const [k, v] of Object.entries(changes)) if (v !== undefined) plain[k] = v;
  return plain;
}

// La Dolce = its branches, dated on/after the cutover, minus the legacy settlement rows.
function ladolceClause(field, dateField) {
  const c = { [field]: { $in: [...LADOLCE_BRANCHES] }, [dateField]: { $gte: CUTOVER_DATE } };
  return legacy.rowIds.length ? { ...c, _id: { $nin: legacy.rowIds } } : c;
}
// Ryan = exactly the complement (a null / missing branch or date counts as Ryan's).
function ryanClause(field, dateField) {
  return {
    $or: [
      { [field]: { $nin: [...LADOLCE_BRANCHES] } },
      { [dateField]: { $not: { $gte: CUTOVER_DATE } } },
      ...(legacy.rowIds.length ? [{ _id: { $in: legacy.rowIds } }] : []),
    ],
  };
}

export function entityBranchFilter(entity, field = "branch", dateField = "date") {
  if (entity === NO_ROWS) return { [field]: { $in: [] } };
  if (entity === ENTITY.LADOLCE) return ladolceClause(field, dateField);
  if (entity === ENTITY.RYAN) return ryanClause(field, dateField);
  return {};
}

// Narrows a filter a route already built (resolveBranchFilter, ?branch= …) to an entity.
// Other keys are kept; the entity clause is ANDed in ($and), so a date range or $or already in
// the filter is untouched. `field`: flat (possibly dotted) branch key; `dateField`: the
// collection's ENTITY_DATE_FIELD. A requested branch set with no La Dolce branch needs no date
// clause (all Ryan); La Dolce asked for Ryan-only branches → matches nothing.
export function mergeBranchFilter(entity, existingFilter = {}, field = "branch", dateField = "date") {
  const base = { ...(existingFilter || {}) };
  if (entity !== ENTITY.LADOLCE && entity !== ENTITY.RYAN && entity !== NO_ROWS) return base;
  if (entity === NO_ROWS) return { ...base, [field]: { $in: [] } };
  const and = () => ({ ...base, $and: [...(base.$and || []), entityBranchFilter(entity, field, dateField)] });
  if (!(field in base)) return and();

  const cur = base[field];
  const list = cur === null || typeof cur === "string" ? [cur]
    : cur && typeof cur === "object" && Object.keys(cur).length === 1 && Array.isArray(cur.$in) ? cur.$in : null;
  if (!list) return and(); // any other operator shape
  const ld = list.filter((b) => LADOLCE_BRANCHES.includes(b));
  if (entity === ENTITY.RYAN) return ld.length ? and() : base;
  if (!ld.length) return { ...base, [field]: { $in: [] } };
  if (typeof cur !== "string") base[field] = { $in: ld };
  return and();
}
