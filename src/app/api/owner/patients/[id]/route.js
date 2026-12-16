import { patientFile } from "@/lib/owner/metrics/patientDetails";
import { ownerRoute } from "@/lib/owner/route";

export const GET = ownerRoute(({ params, ctx }) => patientFile(params.id, ctx), { cacheTtl: 30 });
