import { parseBooks, parseMonth, targetsWithProgress } from "@/lib/owner/metrics/targets";
import { TARGET_SCOPES } from "@/models/OwnerTarget";
import { ownerRoute } from "@/lib/owner/route";

// GET ?year&month&books&scope → targets with actual, achievement, pace, status (tiles, sales grids).
export const GET = ownerRoute(async ({ query, ctx }) => targetsWithProgress({
  ...parseMonth(query), books: parseBooks(query.books, ctx.entity), scope: TARGET_SCOPES.includes(query.scope) ? query.scope : undefined,
}), { cacheTtl: 60 });
