import mongoose from "mongoose";

// One owner-panel alert: the latest state of a rule's finding for one scope (key = ruleId:scope).
const itemSchema = new mongoose.Schema({ type: String, id: String, label: String, sub: String, href: String, books: String }, { _id: false });
const ownerAlertSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  ruleId: { type: String, required: true },
  department: String,
  scope: String,
  severity: { type: String, enum: ["info", "warning", "critical"], default: "warning" },
  title: String,
  detail: String,
  count: Number,
  amount: Number,
  href: String,
  items: { type: [itemSchema], default: [] }, // first 50, each tagged with its books
  itemKeys: { type: [String], default: [] }, // every item (uncapped): resolve acks these (OwnerAlertAck)
  booksCount: { type: mongoose.Schema.Types.Mixed, default: null }, // { RYAN: n, LADOLCE: m } when a scope mixes books
  status: { type: String, enum: ["open", "snoozed", "resolved"], default: "open" },
  autoResolved: { type: Boolean, default: false },
  firstSeenAt: Date,
  lastSeenAt: Date,
  resolvedAt: Date,
  snoozedUntil: Date,
  resolvedBy: { name: String, email: String },
  note: String,
  entity: { type: String, enum: ["RYAN", "LADOLCE", "SHARED"], default: "SHARED" },
}, { timestamps: true });
ownerAlertSchema.index({ status: 1, department: 1, severity: 1 });
ownerAlertSchema.index({ lastSeenAt: -1 });
ownerAlertSchema.index({ "items.id": 1 });

export default mongoose.models.OwnerAlert || mongoose.model("OwnerAlert", ownerAlertSchema);
