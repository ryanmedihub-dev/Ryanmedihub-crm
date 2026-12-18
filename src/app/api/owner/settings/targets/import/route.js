import { OwnerParamError } from "@/lib/owner/params";
import { parseTargetSheet, scopeItems } from "@/lib/owner/metrics/targets";
import { ownerRoute } from "@/lib/owner/route";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

const MAX_BYTES = 2 * 1024 * 1024;

// POST multipart file → { rows, errors } to preview in the grid. Nothing is saved here.
export const POST = ownerRoute(async ({ req }) => {
  const file = (await req.formData().catch(() => null))?.get("file");
  if (!file || typeof file.arrayBuffer !== "function") throw new OwnerParamError("Choose the filled targets sheet");
  if (file.size > MAX_BYTES) throw new OwnerParamError("The file is over 2 MB");
  return parseTargetSheet(Buffer.from(await file.arrayBuffer()), await scopeItems());
}, { cacheTtl: 0, write: true });
