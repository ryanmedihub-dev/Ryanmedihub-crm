// Accounts list (balances, money in / out) or the cash-and-bank balance per day (seriesDays).
// Moved out of /api/close-book/accounts (owner panel v2 part 10a). No change in output.
// entity: exempt — entity goes to buildBalanceMatch / getOpeningBalances / getAccountRollup, which filter the books.
import Transactions from "@/models/Transactions";
import { accountsSync } from "@/lib/masterData";
import { getAccountRollup, LOAN_ACCOUNTS } from "@/lib/accountRollup";
import {
  buildBalanceMatch,
  getOpeningBalances,
  round2,
  SIGNED_AMOUNT,
} from "@/lib/accountBalances";

export async function computeAccountsRollup({ filter, from, to, branch, seriesDays, accountsParam, entity }) {
    if (seriesDays) {
      const days = Math.min(90, Math.max(1, parseInt(seriesDays)));
      const end = new Date();
      const start = new Date(end);
      start.setDate(start.getDate() - (days - 1));
      start.setHours(0, 0, 0, 0);

      const cashAccounts = accountsSync().filter((a) => !LOAN_ACCOUNTS.includes(a));
      const openings = await getOpeningBalances(cashAccounts, start, branch || null, entity);
      const startingBalance = cashAccounts.reduce(
        (s, a) => s + (openings[a]?.openingBalance || 0),
        0,
      );

      const dailyRows = await Transactions.aggregate([
        { $match: buildBalanceMatch({ accounts: cashAccounts, from: start, to: end, branch, entity }) },
        {
          $project: {
            day: { $dateToString: { format: "%Y-%m-%d", date: "$date", timezone: "Asia/Kolkata" } },
            net: SIGNED_AMOUNT,
          },
        },
        { $group: { _id: "$day", net: { $sum: "$net" } } },
      ]);

      const byDay = new Map(dailyRows.map((r) => [r._id, r.net]));
      const series = [];
      let running = startingBalance;
      for (let i = 0; i < days; i++) {
        const d = new Date(start);
        d.setDate(d.getDate() + i);
        const key = d.toISOString().slice(0, 10);
        running = round2(running + (byDay.get(key) || 0));
        series.push({ date: key, balance: running });
      }

      return { success: true, series };
    }

    const rows = await getAccountRollup({ filter, from, to, branch, accountsParam, entity });

    return { success: true, rows };
}
