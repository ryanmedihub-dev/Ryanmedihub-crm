import mongoose from "mongoose";

// One item of an alert the owner has seen (baseline / resolved). Acked items don't raise alerts; the
// runner deletes an ack once its item stops matching, so the same problem coming back alerts again.
// itemKey: stable id of the thing, e.g. "patient:<id>", "account:Cash Book:2026-11", "spend:2026-12-17".
const ownerAlertAckSchema = new mongoose.Schema({
  ruleId: { type: String, required: true },
  itemKey: { type: String, required: true },
  ackedAt: Date,
  reason: { type: String, enum: ["baseline", "resolved", "snoozed"] },
  by: { name: String, email: String },
}, { timestamps: false });
ownerAlertAckSchema.index({ ruleId: 1, itemKey: 1 }, { unique: true });

export default mongoose.models.OwnerAlertAck || mongoose.model("OwnerAlertAck", ownerAlertAckSchema);
