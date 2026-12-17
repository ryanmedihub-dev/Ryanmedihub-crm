// Every alert rule. To add one: write it in its department file under rules/ and it is listed here.
import { CLINIC_RULES } from "@/lib/owner/alerts/rules/clinic";
import { FINANCE_RULES } from "@/lib/owner/alerts/rules/finance";
import { MARKETING_RULES } from "@/lib/owner/alerts/rules/marketing";
import { COLLAB_RULES, HR_RULES, INVENTORY_RULES } from "@/lib/owner/alerts/rules/people";
import { SALES_RULES } from "@/lib/owner/alerts/rules/sales";
import { SURGERY_RULES } from "@/lib/owner/alerts/rules/surgery";

export const RULES = [...CLINIC_RULES, ...SURGERY_RULES, ...SALES_RULES, ...MARKETING_RULES, ...FINANCE_RULES, ...COLLAB_RULES, ...HR_RULES, ...INVENTORY_RULES];
const byId = new Map(RULES.map((r) => [r.id, r]));
if (byId.size !== RULES.length) throw new Error("Duplicate alert rule id");
export const getRule = (id) => byId.get(id) || null;
