// One payroll row per employee: payables raised (salary / incentive) and "salary not raised" merged.
// Pure (team.payroll.test.mjs).
const blank = () => ({ raised: 0, paid: 0, pending: 0 });
const add = (a, b) => ({ raised: a.raised + b.raised, paid: a.paid + b.paid, pending: a.pending + b.pending });

// raised: [{ id, name, employeeId, branch, role, salary, incentive }], notRaised: [{ id, name, …, baseSalary }]
export function mergePayroll(raised, notRaised, round = (s) => s) {
  const byId = new Map();
  for (const r of raised) byId.set(r.id, { ...r, salary: r.salary || blank(), incentive: r.incentive || blank(), notRaised: false });
  for (const p of notRaised) {
    const row = byId.get(p.id);
    if (row) Object.assign(row, { notRaised: true, baseSalary: p.baseSalary });
    else byId.set(p.id, { id: p.id, name: p.name, employeeId: p.employeeId, branch: p.branch, role: p.role, salary: blank(), incentive: blank(), notRaised: true, baseSalary: p.baseSalary });
  }
  const pending = (r) => r.salary.pending + r.incentive.pending;
  const rows = [...byId.values()].sort((a, b) => pending(b) - pending(a) || Number(a.notRaised) - Number(b.notRaised) || a.name.localeCompare(b.name));
  const flagged = rows.filter((r) => r.notRaised);
  return {
    rows: rows.map((r) => ({ ...r, salary: round(r.salary), incentive: round(r.incentive) })),
    totals: {
      salary: round(rows.reduce((t, r) => add(t, r.salary), blank())),
      incentive: round(rows.reduce((t, r) => add(t, r.incentive), blank())),
      notRaised: flagged.length,
      notRaisedSalary: flagged.reduce((s, r) => s + (r.baseSalary || 0), 0),
    },
  };
}
