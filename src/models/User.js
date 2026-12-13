import mongoose from "mongoose";
import bcrypt from 'bcryptjs';
import { defaultEntityFor, isMultiEntityRole, LADOLCE_BRANCHES } from "@/lib/entities";

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true, select: false },
  role: {
    type: String,
    enum: ['owner', 'super-admin', 'admin', 'sales', 'reception', 'collab', 'surgery', 'counsellor', 'stock', 'hr', 'hr-admin'],
    default: 'reception',
    lowercase: true,
  },
  branch: { type: String },
  // Which books the user works in. Derived from role/branch when not set (pre-validate below).
  entity: { type: String, enum: ["RYAN", "LADOLCE", "ALL"], default: null },
  lastLogin: Date,

  sessionVersion: {
    type: Number,
    default: 0,
    select: false
  },

  passwordChangedAt: Date,

}, { timestamps: true });

userSchema.pre("validate", function () {
  if (isMultiEntityRole(this.role)) {
    this.entity = "ALL";
    return;
  }
  // A branch move without an explicit entity re-derives the entity (e.g. Mumbai → Delhi
  // reception). An entity that was set explicitly is validated, never silently changed.
  if (!this.entity || (this.isModified("branch") && !this.isModified("entity") && !entityFitsBranch(this.entity, this.branch))) {
    this.entity = defaultEntityFor({ role: this.role, branch: this.branch });
  }
  if (this.entity === "ALL") {
    this.invalidate("entity", "Only super-admin and owner can see both Ryan Medihub and La Dolce books.");
  } else if (!entityFitsBranch(this.entity, this.branch)) {
    this.invalidate(
      "entity",
      this.entity === "LADOLCE"
        ? `A La Dolce user must be on branch Mumbai or All, not "${this.branch}".`
        : "A user on branch Mumbai belongs to La Dolce, not Ryan Medihub.",
    );
  }
});

function entityFitsBranch(entity, branch) {
  if (entity === "LADOLCE") return !branch || branch === "All" || LADOLCE_BRANCHES.includes(branch);
  if (entity === "RYAN") return !LADOLCE_BRANCHES.includes(branch);
  return true;
}

userSchema.pre("save", async function () {
  if (!this.isModified("password")) return;

  this.password = await bcrypt.hash(this.password, 12);

  if (!this.isNew) {
    this.sessionVersion = (this.sessionVersion || 0) + 1;
    this.passwordChangedAt = Date.now();
  }
});

userSchema.methods.correctPassword = async function (candidatePass, userPass) {
  return await bcrypt.compare(candidatePass, userPass);
};

userSchema.methods.changedPasswordAfter = function(JWTTimestamp) {
  if (this.passwordChangedAt) {
    const changedTimestamp = parseInt(this.passwordChangedAt.getTime() / 1000, 10);
    return JWTTimestamp < changedTimestamp;
  }
  return false;
};

export default mongoose.models.User || mongoose.model('User', userSchema);