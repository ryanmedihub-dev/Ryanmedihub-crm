// Removes the leads one upload created.
import { revertBatch } from "@/lib/owner/marketingWrites";
import { ownerRoute } from "@/lib/owner/route";

export const POST = ownerRoute(({ params, ctx }) => revertBatch(params.id, ctx.actor), { write: true });
