import { leadBatches } from "@/lib/owner/marketingWrites";
import { ownerRoute } from "@/lib/owner/route";

export const GET = ownerRoute(({ query }) => leadBatches(query.campaignId), { cacheTtl: 0 });
