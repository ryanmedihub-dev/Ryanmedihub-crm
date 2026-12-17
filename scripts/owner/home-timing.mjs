// Home (overview) timing and block errors, read-only. 10 uncached runs per period.
//   node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/owner/home-timing.mjs
const { default: mongoose } = await import("mongoose");
await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, autoCreate: false, maxPoolSize: 10 });
globalThis.mongoose = { conn: mongoose, promise: Promise.resolve(mongoose) };
await (await import("@/lib/legacySettlements")).loadLegacySettlements(mongoose.connection.db);
await (await import("@/lib/masterData")).warmup();
const { overview } = await import("@/lib/owner/overview");
const { resolvePreset } = await import("@/lib/owner/periods");
const { todayISTKey } = await import("@/lib/dates");
const log = console.log;
for (const preset of ["today", "thisMonth"]) {
  const ms = [], block = {};
  for (let i = 0; i < 10; i++) {
    console.log = (s) => { const m = /overview (\w+): (\d+)ms/.exec(s); if (m) (block[m[1]] ||= []).push(Number(m[2])); };
    const t = Date.now();
    const o = await overview({ ...resolvePreset(preset), branch: "All" }, { entity: "ALL" }, { today: todayISTKey() });
    ms.push(Date.now() - t);
    console.log = log;
    if (!i) {
      log(preset, "errors:", Object.entries(o).filter(([, v]) => v.error).map(([k, v]) => `${k}: ${v.error}`).join("; ") || "none");
      log(" agents", JSON.stringify(o.agents.data), "payroll", JSON.stringify(o.payroll.data), "OT today", o.surgeryToday.data?.count, "alerts", o.alerts.data?.total, "targets", o.targets.data?.rows.length);
      log(" strip", JSON.stringify(o.branches.data?.rows.map((r) => [r.key, r.revenue])), "sales", o.sales.data?.revenue);
    }
  }
  log(preset, "ms:", ms.join(" "));
  log(" slowest blocks (median):", Object.entries(block).map(([k, v]) => [k, v.sort((a, b) => a - b)[5]]).sort((a, b) => b[1] - a[1]).slice(0, 8).map((x) => x.join(" ")).join(", "));
}
await mongoose.disconnect();
