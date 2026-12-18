// Opening balances entered per account (company and per branch) for the active books.
// Moved out of GET /api/close-book/opening-balance (owner panel v2 part 10a). No change in output.
import { rowAllowed } from "@/lib/entities";
import AccountPeriod, { periodEntityOf } from "@/models/AccountPeriod";
import { accountsSync } from "@/lib/masterData";

export async function getOpeningBalanceSeeds({ branch, entity }) {
    const seeds = await AccountPeriod.find({
      account: { $in: accountsSync() },
      isClosed: true,
      totalIn: 0,
      totalOut: 0,
      transactionCount: 0,
    })
      .sort({ periodEnd: 1 })
      .lean()
      // Branch seeds of the active books; company-level (branch: null) seeds of those books.
      // ponytail: the Combined view lists Ryan's company seeds only (one row per account here);
      // show both books side by side if La Dolce starts using company-level seeds.
      .then((rows) => {
        const companyBooks = entity === "ALL" ? "RYAN" : entity;
        return rows.filter((s) => (s.branch ? rowAllowed(entity, { branch: s.branch, date: s.periodStart }) : periodEntityOf(s) === companyBooks));
      });

    const pick = new Map();
    for (const s of seeds) {
      const key = `${s.account}|${s.branch ?? ""}`;
      if (!pick.has(key)) pick.set(key, s);
    }

    const branchesOf = (account) =>
      [...pick.values()]
        .filter((s) => s.account === account && s.branch)
        .map((s) => ({ branch: s.branch, openingBalance: s.openingBalance, asOf: s.periodEnd }));

    const openingBalances = accountsSync().map((account) => {
      const branchRows = branchesOf(account);

      if (!branch) {
        const companySeed = pick.get(`${account}|`);
        if (branchRows.length > 0) {
          const total = branchRows.reduce((t, b) => t + (b.openingBalance || 0), 0);
          return {
            account,
            branch: null,
            openingBalance: Math.round(total * 100) / 100,
            asOf: branchRows.reduce((l, b) => (!l || b.asOf > l ? b.asOf : l), null),
            notes: "",
            set: true,
            derivedFromBranches: true,
            branches: branchRows,
          };
        }
        return {
          account,
          branch: null,
          openingBalance: companySeed?.openingBalance ?? null,
          asOf: companySeed?.periodEnd ?? null,
          notes: companySeed?.notes || "",
          set: !!companySeed,
          derivedFromBranches: false,
          branches: [],
        };
      }

      const s = pick.get(`${account}|${branch}`);
      return {
        account,
        branch,
        openingBalance: s?.openingBalance ?? null,
        asOf: s?.periodEnd ?? null,
        notes: s?.notes || "",
        set: !!s,
        derivedFromBranches: false,
        branches: branchRows,
      };
    });

    return openingBalances;
}
