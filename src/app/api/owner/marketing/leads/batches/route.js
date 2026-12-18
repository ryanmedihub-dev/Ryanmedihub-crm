import { leadBatches } from "@/lib/owner/marketingWrites";
import { ownerRoute } from "@/lib/owner/route";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

export const GET = ownerRoute(({ query }) => leadBatches(query.campaignId), { cacheTtl: 0 });
