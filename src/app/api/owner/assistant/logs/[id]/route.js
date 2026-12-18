import mongoose from "mongoose";
import { OwnerParamError } from "@/lib/owner/params";
import { ownerRoute } from "@/lib/owner/route";
import OwnerAiLog from "@/models/OwnerAiLog";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

// PATCH { feedback: "up" | "down" | null } on one answer.
export const PATCH = ownerRoute(async ({ params, req }) => {
  const { feedback = null } = await req.json().catch(() => ({}));
  if (![null, "up", "down"].includes(feedback)) throw new OwnerParamError("feedback must be up, down or null");
  if (!mongoose.isValidObjectId(params.id)) throw new OwnerParamError("Answer not found", 404);
  const l = await OwnerAiLog.findByIdAndUpdate(params.id, { $set: { feedback } });
  if (!l) throw new OwnerParamError("Answer not found", 404);
  return { id: params.id, feedback };
}, { cacheTtl: 0 });
