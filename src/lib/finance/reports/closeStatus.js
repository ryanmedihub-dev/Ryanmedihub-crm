// entity: exempt — books filtered by periodEntityMatch(entity) from the AccountPeriod model (same as the close-book routes).
// One answer to "is this account closed?" for every owner view (accounts list, ledger header,
// close-book period status, the periodNotClosed alert, AI tools). An opening-balance seed
// (periodStart === periodEnd) is NOT a close: it only says when the opening was set.
import AccountPeriod, { isOpeningSeed, periodEntityMatch } from "@/models/AccountPeriod";

const day = (d) => new Date(d).toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });

// Closes are account-level (branch: null, the Close Book screen). Opening seeds are per branch:
// with no branch, the earliest seed of any branch is "opening set on"; with a branch, that branch's.
export function closeStatusFromPeriods(periods = [], branch = null) {
  const sorted = [...periods].sort((a, b) => new Date(b.periodEnd) - new Date(a.periodEnd));
  const last = sorted.find((p) => p.isClosed && !isOpeningSeed(p) && !p.branch);
  const seed = sorted.findLast((p) => isOpeningSeed(p) && (!branch || p.branch === branch));
  const openingSetOn = seed ? new Date(seed.periodEnd) : null;
  return {
    lastClosedPeriod: last ? { from: last.periodStart, to: last.periodEnd, closedAt: last.closedAt || null, closedBy: last.closedBy?.name || "" } : null,
    openingSetOn,
    label: last ? `Closed up to ${day(last.periodEnd)}` : openingSetOn ? `Opening set on ${day(openingSetOn)} · never closed` : "Never closed",
  };
}

export async function getAccountsCloseStatus(accounts, entity, branch = null) {
  const periods = await AccountPeriod.find({ account: { $in: accounts }, ...periodEntityMatch(entity) })
    .select("account branch periodStart periodEnd isClosed closedAt closedBy.name").lean();
  return new Map(accounts.map((a) => [a, closeStatusFromPeriods(periods.filter((p) => p.account === a), branch)]));
}

export const getAccountCloseStatus = async (account, entity, branch = null) => (await getAccountsCloseStatus([account], entity, branch)).get(account);
