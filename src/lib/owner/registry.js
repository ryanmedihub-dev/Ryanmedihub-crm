// Every figure (METRICS) and every Excel download (DATASETS) of the owner panel. Pages, downloads
// and the AI assistant all go through here, so they can't disagree. To add one, add it to its
// department file under metrics/ or datasets/.
import { ALL_BRANCHES } from "@/lib/branches";
import { NO_BRANCH } from "@/lib/owner/filters";
import { memo } from "@/lib/owner/memo";
import { isDayKey } from "@/lib/owner/periods";
import { OwnerParamError, validateParams } from "@/lib/owner/params";
import { SALES_METRICS } from "@/lib/owner/metrics/sales";
import { PATIENT_METRICS } from "@/lib/owner/metrics/patients";
import { PATIENT_DETAIL_METRICS } from "@/lib/owner/metrics/patientDetails";
import { TEAM_METRICS } from "@/lib/owner/metrics/team";
import { SURGERY_METRICS } from "@/lib/owner/metrics/surgery";
import { INVENTORY_METRICS } from "@/lib/owner/metrics/inventory";
import { FINANCE_METRICS } from "@/lib/owner/metrics/finance";
import { MARKETING_METRICS } from "@/lib/owner/metrics/marketing";
import { MARKETING_DEPT_METRICS } from "@/lib/owner/metrics/marketingDept";
import { FINANCE_DEPT_METRICS } from "@/lib/owner/metrics/financeDept";
import { FINANCE_DOC_METRICS } from "@/lib/owner/metrics/financeDocs";
import { COLLAB_METRICS } from "@/lib/owner/metrics/collab";
import { HR_METRICS } from "@/lib/owner/metrics/hr";
import { COLLAB_DEPT_METRICS } from "@/lib/owner/metrics/collabDept";
import { PEOPLE_DEPT_METRICS } from "@/lib/owner/metrics/peopleDept";
import { INVENTORY_DEPT_METRICS } from "@/lib/owner/metrics/inventoryDept";
import { ALERT_DATASETS, ALERT_METRICS } from "@/lib/owner/metrics/alerts";
import { TARGET_METRICS_LIST } from "@/lib/owner/metrics/targets";
import { BRANCH_DATASETS, BRANCH_METRICS } from "@/lib/owner/metrics/branches";
import { SALES_ORG_METRICS } from "@/lib/owner/metrics/salesOrg";
import { SURGERY_DEPT_METRICS } from "@/lib/owner/metrics/surgeryDept";
import { SURGERY_DEPT_DATASETS } from "@/lib/owner/datasets/surgeryDept";
import { CLINIC_METRICS } from "@/lib/owner/metrics/clinic";
import { CLINIC_DATASETS } from "@/lib/owner/datasets/clinic";
import { SALES_DEPT_DATASETS } from "@/lib/owner/datasets/salesDept";
import { SALES_DATASETS } from "@/lib/owner/datasets/sales";
import { PATIENT_DATASETS } from "@/lib/owner/datasets/patients";
import { TEAM_DATASETS } from "@/lib/owner/datasets/team";
import { SURGERY_DATASETS } from "@/lib/owner/datasets/surgery";
import { FINANCE_DATASETS } from "@/lib/owner/datasets/finance";
import { FINANCE_DEPT_DATASETS } from "@/lib/owner/datasets/financeDept";
import { MARKETING_DATASETS } from "@/lib/owner/datasets/marketing";
import { COLLAB_DATASETS, HR_DATASETS } from "@/lib/owner/datasets/collabHr";
import { DEBUG_DATASETS } from "@/lib/owner/datasets/debug";
import { RAW_DATASETS } from "@/lib/owner/datasets/raw";
import { AI_DATASETS } from "@/lib/owner/datasets/ai";

export { OwnerParamError };

const METRICS = [...SALES_METRICS, ...PATIENT_METRICS, ...PATIENT_DETAIL_METRICS, ...TEAM_METRICS, ...SURGERY_METRICS, ...INVENTORY_METRICS, ...FINANCE_METRICS, ...FINANCE_DEPT_METRICS, ...FINANCE_DOC_METRICS, ...MARKETING_METRICS, ...MARKETING_DEPT_METRICS, ...COLLAB_METRICS, ...COLLAB_DEPT_METRICS, ...HR_METRICS, ...PEOPLE_DEPT_METRICS, ...INVENTORY_DEPT_METRICS, ...ALERT_METRICS, ...TARGET_METRICS_LIST, ...BRANCH_METRICS, ...SALES_ORG_METRICS, ...CLINIC_METRICS, ...SURGERY_DEPT_METRICS];
const DATASETS = [...SALES_DATASETS, ...SALES_DEPT_DATASETS, ...CLINIC_DATASETS, ...SURGERY_DEPT_DATASETS, ...PATIENT_DATASETS, ...TEAM_DATASETS, ...SURGERY_DATASETS, ...FINANCE_DATASETS, ...FINANCE_DEPT_DATASETS, ...MARKETING_DATASETS, ...COLLAB_DATASETS, ...HR_DATASETS, ...RAW_DATASETS, ...AI_DATASETS, ...BRANCH_DATASETS, ...ALERT_DATASETS, ...DEBUG_DATASETS];

const byId = (list, what) => {
  const map = new Map(list.map((x) => [x.id, x]));
  if (map.size !== list.length) throw new Error(`Duplicate owner ${what} id`);
  return map;
};
const metrics = byId(METRICS, "metric");
const datasets = byId(DATASETS, "dataset");

export const getMetric = (id) => metrics.get(id) || null;
export const listMetrics = ({ department, ai } = {}) =>
  METRICS.filter((m) => (!department || m.department === department) && (ai === undefined || !!m.ai === ai));
export const getDataset = (id) => datasets.get(id) || null;
export const listDatasets = () => DATASETS;

// maxRows: a lower row cap (the assistant passes 50). ctx: { entity, actor }. Metrics never see a session, so WhatsApp can run them too.
export async function runMetric(id, params, ctx, { maxRows } = {}) {
  const metric = getMetric(id);
  if (!metric) throw new OwnerParamError(`Unknown metric "${id}"`);
  const clean = validateParams(metric.params, params);
  for (const k of ["from", "to"]) if (clean[k] && !isDayKey(clean[k])) throw new OwnerParamError(`${k} is not a real date`);
  if (clean.from && clean.to && clean.from > clean.to) throw new OwnerParamError("from must not be after to");
  if (clean.branch && !["All", "MAIN", "COLLAB", NO_BRANCH, ...ALL_BRANCHES].includes(clean.branch)) {
    throw new OwnerParamError(`Unknown branch "${clean.branch}". Branches: ${ALL_BRANCHES.join(", ")}, MAIN, COLLAB, ${NO_BRANCH} (no branch recorded), All`);
  }

  const started = Date.now();
  const result = await memo(ctx, `metric:${id}:${JSON.stringify(clean)}`, () => metric.run(clean, ctx)); // same metric twice in one request: once
  const ms = Date.now() - started;
  if (ms > 2000) console.warn(`[owner] slow metric ${id}: ${ms}ms`);
  if (process.env.OWNER_TIMING === "1") console.log(`[owner-timing] metric ${id} ${ms}ms`); // per metric inside composed endpoints

  const cap = Math.min(clean.limit || Infinity, maxRows || Math.max(metric.maxRows || 200, clean.pageSize || 0)); // a page is never cut short of the size it asked for
  if (Array.isArray(result?.rows) && result.rows.length > cap) {
    return { ...result, rows: result.rows.slice(0, cap), totalRows: result.rows.length, truncated: true };
  }
  return result;
}
