import { patientFile } from "@/lib/owner/metrics/patientDetails";
import { ownerRoute } from "@/lib/owner/route";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

export const GET = ownerRoute(({ params, ctx }) => patientFile(params.id, ctx), { cacheTtl: 30 });
