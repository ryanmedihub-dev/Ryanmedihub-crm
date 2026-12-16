import mongoose from "mongoose";

// A file the assistant offered: only the parameters are stored; the Excel is built when opened.
const ownerAiFileSchema = new mongoose.Schema({
  kind: { type: String, enum: ["dataset", "query"], required: true },
  title: String,
  dataset: String, // kind dataset
  filters: { type: mongoose.Schema.Types.Mixed, default: {} },
  columns: [String],
  sourceCollection: String, // kind query
  pipelineJson: String,
  entity: String, // the books it was made in
  rows: Number,
  userKey: String,
  at: { type: Date, default: Date.now },
});

export default mongoose.models.OwnerAiFile || mongoose.model("OwnerAiFile", ownerAiFileSchema);
