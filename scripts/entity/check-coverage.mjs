// Entity-separation coverage gate:  npm run check:entity
// Flags any API route / lib file that imports a finance model or finance aggregation lib but
// neither imports lib/entities / lib/entityContext nor carries an `// entity: exempt —` comment.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FINANCE = /(?:from|import)\s+["'][^"']*(?:models\/(?:Transactions|Payable|Receivable|Advance|Borrowing|AccountTransfer|SuspenseEntry|AccountPeriod|CollabCase|CollabSettlement|BankRoutingRule)|lib\/(?:payableAggregation|receivableAggregation|receivableAllocation|prpSessions|accountBalances|accountRollup|cashFlowAggregation|accountPeriods|periodLock|entryCore|owner\/metrics\/finance|ai\/features\/finance))(?:\.js)?["'/]/;
// Covered = filters through the entity helpers, threads an entity option into a lib, or is exempt.
const COVERED = /(?:from|import)\s+["'][^"']*lib\/(?:entities|entityContext)(?:\.js)?["']|\{ finance: true \}|entity = "ALL"|ctx\.entity|\/\/ entity: exempt —/;

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(d, e.name);
  return e.isDirectory() ? walk(p) : /\.(js|jsx|mjs)$/.test(e.name) ? [p] : [];
});
const files = [
  ...walk(path.join(ROOT, "src/app/api")).filter((f) => f.endsWith("route.js")),
  ...walk(path.join(ROOT, "src/lib")),
];

const flagged = files
  .filter((f) => !/\.test\.mjs$/.test(f))
  .filter((f) => { const s = fs.readFileSync(f, "utf8"); return FINANCE.test(s) && !COVERED.test(s); })
  .map((f) => path.relative(ROOT, f).replace(/\\/g, "/"));

// La Dolce cutover: a file that queries Payable / Receivable (dated by createdAt, not date) through
// an entity filter must pass ENTITY_DATE_FIELD, or say why not ("// entity: date-field —").
const OBLIGATION = /\b(?:Payable|Receivable)\.(?:aggregate|find|findOne|countDocuments|distinct)\(/;
const ENTITY_CALL = /\b(?:mergeBranchFilter|entityBranchFilter|scopedMerge|scopedFilter)\(/;
const dateFlagged = files
  .filter((f) => !/\.test\.mjs$/.test(f) && !/lib[\\/](?:entities|entityContext)\.js$/.test(f))
  .filter((f) => { const s = fs.readFileSync(f, "utf8"); return OBLIGATION.test(s) && ENTITY_CALL.test(s) && !/ENTITY_DATE_FIELD|\/\/ entity: date-field —/.test(s); })
  .map((f) => path.relative(ROOT, f).replace(/\\/g, "/"));
if (dateFlagged.length) {
  console.error(`check:entity — ${dateFlagged.length} file(s) filter Payable / Receivable without ENTITY_DATE_FIELD:\n  ${dateFlagged.join("\n  ")}`);
  process.exit(1);
}

if (flagged.length) {
  console.error(`check:entity — ${flagged.length} finance file(s) without an entity filter or exemption:\n  ${flagged.join("\n  ")}`);
  console.error('\nFix: filter through lib/entities / lib/entityContext, or add "// entity: exempt — <reason>".');
  process.exit(1);
}
console.log(`check:entity — ${files.length} files scanned, every finance file is covered or exempt.`);
