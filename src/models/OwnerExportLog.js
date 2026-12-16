import mongoose from "mongoose";

// One row per file downloaded from the owner panel (or sent by its assistant).
const ownerExportLogSchema = new mongoose.Schema({
  dataset: { type: String, required: true },
  filters: { type: mongoose.Schema.Types.Mixed, default: {} },
  entity: String,
  format: String,
  rows: Number,
  truncated: { type: Boolean, default: false },
  ms: Number,
  by: { name: String, email: String },
  at: { type: Date, default: Date.now },
});
ownerExportLogSchema.index({ at: -1 });

export default mongoose.models.OwnerExportLog || mongoose.model("OwnerExportLog", ownerExportLogSchema);
