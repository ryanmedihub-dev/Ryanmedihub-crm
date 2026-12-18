import { buildAiFile } from "@/lib/owner/ai/files";
import { fileResponse } from "@/lib/owner/export";
import { ownerRoute } from "@/lib/owner/route";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

export const maxDuration = 60;

// GET → the Excel file, built now from the stored parameters, in the books it was made in.
// Not gated on OWNER_AI_ENABLED: a file already sent stays downloadable.
export const GET = ownerRoute(async ({ params, ctx }) => fileResponse(await buildAiFile(params.id, ctx)), { cacheTtl: 0 });
