import mongoose from "mongoose";

// One row per WhatsApp message to the owner assistant: Meta retries webhooks, so the unique id
// makes a message answered once.
const ownerAiInboundSchema = new mongoose.Schema({
  waMessageId: { type: String, required: true, unique: true },
  from: String, // last 10 digits
  type: String,
  receivedAt: { type: Date, default: Date.now },
  status: { type: String, enum: ["processing", "done", "failed"], default: "processing" },
  error: String,
});

export default mongoose.models.OwnerAiInbound || mongoose.model("OwnerAiInbound", ownerAiInboundSchema);
