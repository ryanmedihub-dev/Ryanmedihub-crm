import { employeeFile } from "@/lib/owner/metrics/team";
import { ownerRoute } from "@/lib/owner/route";

export const GET = ownerRoute(({ params, filters: { from, to }, ctx }) => employeeFile(params.id, { from, to }, ctx), { cacheTtl: 30, defaultPreset: "today" });
