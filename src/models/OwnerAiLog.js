import mongoose from "mongoose";

// One row per question to the owner assistant: what was asked, which tools ran, tokens, time, feedback.
const ownerAiLogSchema = new mongoose.Schema({
  channel: { type: String, enum: ["web", "whatsapp"], required: true },
  userKey: String,
  conversationId: mongoose.Schema.Types.ObjectId,
  question: String,
  answer: String,
  trace: [{ _id: false, name: String, args: mongoose.Schema.Types.Mixed, ms: Number, rows: Number, error: String }],
  model: String,
  tokensIn: { type: Number, default: 0 },
  tokensOut: { type: Number, default: 0 },
  ms: Number,
  rounds: Number,
  files: [{ _id: false, fileId: String, fileName: String, rows: Number }],
  books: String,
  // Page assistant: where it was asked (route, record type / id, mode). Never the values on screen.
  pageContext: { type: mongoose.Schema.Types.Mixed, default: null },
  error: String,
  feedback: { type: String, enum: ["up", "down", null], default: null },
  at: { type: Date, default: Date.now },
});
ownerAiLogSchema.index({ at: -1 });
ownerAiLogSchema.index({ channel: 1, at: -1 });

export default mongoose.models.OwnerAiLog || mongoose.model("OwnerAiLog", ownerAiLogSchema);
