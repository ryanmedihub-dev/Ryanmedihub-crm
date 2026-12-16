import mongoose from "mongoose";

// A chat with the owner assistant: one per "New chat" on the web, one rolling per WhatsApp number.
const ownerAiConversationSchema = new mongoose.Schema({
  channel: { type: String, enum: ["web", "whatsapp"], required: true },
  userKey: { type: String, required: true }, // email (web) or phone (WhatsApp)
  title: { type: String, default: "" },
  messages: [{ _id: false, role: { type: String, enum: ["user", "assistant"] }, content: String, logId: mongoose.Schema.Types.ObjectId, files: [{ _id: false, fileId: String, fileName: String, rows: Number }], at: { type: Date, default: Date.now } }],
  books: String,
  deleted: { type: Boolean, default: false },
}, { timestamps: true });
ownerAiConversationSchema.index({ userKey: 1, channel: 1, deleted: 1, updatedAt: -1 });

export default mongoose.models.OwnerAiConversation || mongoose.model("OwnerAiConversation", ownerAiConversationSchema);
