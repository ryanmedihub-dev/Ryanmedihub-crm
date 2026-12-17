"use client";

import useCrmData from "@/lib/useCrmData";

// The company's (branch "All") or one branch's target for a metric, with progress, when the page shows
// "This month". One request per page: every tile shares the SWR key.
export default function useTarget(filters, metric) {
  const branch = filters?.branch;
  const on = !!metric && filters?.preset === "thisMonth" && branch && !["MAIN", "COLLAB"].includes(branch);
  const { data } = useCrmData(on ? "/api/owner/targets" : null);
  if (!on) return null;
  const scope = branch === "All" ? "company" : "branch", id = branch === "All" ? "" : branch;
  return data?.data?.rows?.find((r) => r.scope === scope && r.scopeId === id && r.metric === metric) || null;
}
