import mongoose from "mongoose";

// Owner panel settings, one document per key: "alerts:run" (last run + per-rule log), "alerts:lock",
// "alerts:rules" (mute / severity / settings overrides per rule; part 04 edits them), targets (part 04).
const ownerSettingSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  value: { type: mongoose.Schema.Types.Mixed, default: null },
  until: Date, // locks: free after this
  updatedBy: { name: String, email: String },
}, { timestamps: true, minimize: false });

export default mongoose.models.OwnerSetting || mongoose.model("OwnerSetting", ownerSettingSchema);
