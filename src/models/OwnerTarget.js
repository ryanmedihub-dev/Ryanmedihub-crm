import mongoose from "mongoose";

// A monthly target the owner sets (Settings → Targets). scopeId: branch name | TL name | employee id | "" (company).
import { TARGET_BOOKS, TARGET_METRICS, TARGET_SCOPES } from "@/lib/owner/targetsMath";

export { TARGET_METRICS, TARGET_SCOPES };

const ownerTargetSchema = new mongoose.Schema({
  scope: { type: String, enum: TARGET_SCOPES, required: true },
  scopeId: { type: String, default: "" },
  metric: { type: String, enum: TARGET_METRICS, required: true },
  year: { type: Number, required: true },
  month: { type: Number, required: true, min: 1, max: 12 },
  value: { type: Number, required: true, min: 0 },
  books: { type: String, enum: TARGET_BOOKS, default: "ALL" },
  createdBy: { name: String, email: String },
  updatedBy: { name: String, email: String },
}, { timestamps: true });

ownerTargetSchema.index({ scope: 1, scopeId: 1, metric: 1, year: 1, month: 1, books: 1 }, { unique: true });
ownerTargetSchema.index({ year: 1, month: 1, books: 1 });

export default mongoose.models.OwnerTarget || mongoose.model("OwnerTarget", ownerTargetSchema);
