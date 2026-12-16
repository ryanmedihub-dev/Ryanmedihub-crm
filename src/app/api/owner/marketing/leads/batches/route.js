import { leadBatches } from "@/lib/owner/marketingWrites";
import { ownerRoute } from "@/lib/owner/route";

export const GET = ownerRoute(() => leadBatches(), { cacheTtl: 0 });
