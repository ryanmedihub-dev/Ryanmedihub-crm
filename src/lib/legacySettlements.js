// Server-only: loads the legacy-settlement sets into entities.js (setLegacySettlements):
//   docIds — La Dolce-branch payables / receivables / advances dated before the cutover (Ryan's
//            documents) + the ids of those advances' settlement entries;
//   rowIds — rows dated on/after the cutover, on a La Dolce branch, that settle one of them (or,
//            for a contra, whose source transaction is a legacy La Dolce-branch transaction).
//            Those rows are Ryan's (settlements follow the document they settle).
// Called from dbConnect; reloads at most once a minute, and on the next request after any
// finance write (cache.js cacheInvalidate("finance") → markLegacySettlementsStale).
import { CUTOVER_DATE, LADOLCE_BRANCHES, SETTLEMENT_LINK_FIELDS, setLegacySettlements } from "./entities.js";

const TTL_MS = 60_000;
const state = (globalThis.__ladolceLegacyLoader ||= { loadedAt: 0, inflight: null });

export function markLegacySettlementsStale() {
  state.loadedAt = 0;
}

export async function loadLegacySettlements(db, { force = false } = {}) {
  if (!force && Date.now() - state.loadedAt < TTL_MS) return;
  if (!state.inflight) {
    state.inflight = load(db)
      .then(() => { state.loadedAt = Date.now(); })
      .finally(() => { state.inflight = null; });
  }
  return state.inflight;
}

async function load(db) {
  const pre = { $not: { $gte: CUTOVER_DATE } }; // same test as the Ryan filter: no date = Ryan's
  const branch = { $in: [...LADOLCE_BRANCHES] };
  const idOnly = { projection: { _id: 1 } };
  const [payables, receivables, advances] = await Promise.all([
    db.collection("payables").find({ branch, createdAt: pre }, idOnly).toArray(),
    db.collection("receivables").find({ branch, createdAt: pre }, idOnly).toArray(),
    db.collection("advances").find({ branch, date: pre }, { projection: { _id: 1, "settlements._id": 1 } }).toArray(),
  ]);
  const docIds = [
    ...[...payables, ...receivables, ...advances].map((d) => d._id),
    ...advances.flatMap((a) => (a.settlements || []).map((s) => s._id)).filter(Boolean),
  ];

  const late = { branch, date: { $gte: CUTOVER_DATE } };
  const settling = docIds.length ? { ...late, $or: SETTLEMENT_LINK_FIELDS.map((f) => ({ [f]: { $in: docIds } })) } : null;
  const [settlingRows, contras] = await Promise.all([
    settling
      ? Promise.all(["transactions", "advances", "borrowings"].map((c) => db.collection(c).find(settling, idOnly).toArray()))
      : [],
    db.collection("accounttransfers").find({ ...late, sourceTransactionId: { $ne: null } }, { projection: { _id: 1, sourceTransactionId: 1 } }).toArray(),
  ]);
  const legacySources = contras.length
    ? new Set((await db.collection("transactions")
        .find({ _id: { $in: contras.map((c) => c.sourceTransactionId) }, branch, date: pre }, idOnly).toArray()).map((t) => String(t._id)))
    : new Set();

  setLegacySettlements({
    docIds,
    rowIds: [
      ...settlingRows.flat().map((r) => r._id),
      ...contras.filter((c) => legacySources.has(String(c.sourceTransactionId))).map((c) => c._id),
    ],
  });
}
