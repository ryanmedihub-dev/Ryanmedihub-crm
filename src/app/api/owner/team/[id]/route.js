import { employeeFile } from "@/lib/owner/metrics/team";
import { ownerRoute } from "@/lib/owner/route";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

export const GET = ownerRoute(({ params, filters: { from, to }, ctx }) => employeeFile(params.id, { from, to }, ctx), { cacheTtl: 30, defaultPreset: "today" });
