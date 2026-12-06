import mongoose from "mongoose";
import { masterDataEnum } from "@/lib/masterData/validator";
import { ALL_BRANCHES } from "@/lib/branches";
import { CUTOVER_DATE } from "@/lib/entities";

const accountPeriodSchema = new mongoose.Schema(
  {
    account: {
      type: String,
      required: true,
      index: true,
      ...masterDataEnum("ACCOUNT", "account"),
    },

    branch: {
      type: String,
      enum: ALL_BRANCHES,
      default: null,
      index: true,
    },

    // Whose books this close / seed belongs to. Rows written before the field existed read as RYAN
    // (periodEntityMatch). The Phase 6 migration back-fills it and swaps the unique index.
    entity: { type: String, enum: ["RYAN", "LADOLCE"], required: true, default: "RYAN" },

    periodStart: { type: Date, required: true },
    periodEnd: { type: Date, required: true },

    openingBalance: { type: Number, required: true },
    totalIn: { type: Number, required: true },
    totalOut: { type: Number, required: true },
    closingBalance: { type: Number, required: true },
    transactionCount: { type: Number, default: 0 },
    contraCount: { type: Number, default: 0 },

    isClosed: { type: Boolean, default: false },
    closedBy: { name: String, email: String },
    closedAt: Date,
    notes: String,

    log: [
      {
        action: {
          type: String,
          enum: ["Closed", "Reopened", "Recomputed", "Seeded"],
        },
        reason: String,
        previousClosingBalance: Number,
        newClosingBalance: Number,
        performedBy: { name: String, email: String },
        performedAt: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true },
);

export function isOpeningSeed(period) {
  return (
    !!period &&
    new Date(period.periodStart).getTime() === new Date(period.periodEnd).getTime()
  );
}

accountPeriodSchema.index({ account: 1, entity: 1, branch: 1, periodStart: 1, periodEnd: 1 }, { unique: true });

accountPeriodSchema.index({ account: 1, entity: 1, branch: 1, isClosed: 1, periodEnd: -1 });

// Mongo match for one entity's periods; RYAN also matches rows with no entity yet (pre-migration).
// La Dolce's books start at the cutover (lib/entities.js): an earlier La Dolce period is ignored.
export function periodEntityMatch(entity) {
  if (entity === "LADOLCE") return { entity: "LADOLCE", $and: [{ periodStart: { $gte: CUTOVER_DATE } }] }; // $and: callers spread their own periodStart
  if (entity === "RYAN") return { entity: { $in: ["RYAN", null] } };
  return {};
}
export const periodEntityOf = (p) => p?.entity || "RYAN";

export default mongoose.models.AccountPeriod ||
  mongoose.model("AccountPeriod", accountPeriodSchema);
