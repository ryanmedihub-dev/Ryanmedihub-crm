import mongoose from "mongoose";
import "./Patient";

// One AI quality review per patient. imagesKey = the photo set that was reviewed;
// when the photos change the review is stale and gets redone.
const patientAiReviewSchema = new mongoose.Schema(
  {
    patient: { type: mongoose.Schema.Types.ObjectId, ref: "Patient", required: true, unique: true },
    imagesKey: String,
    status: { type: String, enum: ["processing", "done", "failed"], required: true },
    responseId: String, // OpenAI background job id while processing
    startedAt: Date,
    rating: { type: Number, min: 1, max: 5 },
    verdict: String,
    summary: String,
    confidence: { type: String, enum: ["low", "medium", "high"] },
    strengths: [String],
    issues: [{ title: String, detail: String, severity: { type: String, enum: ["minor", "moderate", "major"] } }],
    improvements: [String],
    imagesReviewed: Number,
    model: String,
    error: String,
    reviewedAt: Date,
  },
  { timestamps: true },
);

patientAiReviewSchema.index({ rating: 1, reviewedAt: -1 });

export default mongoose.models.PatientAiReview || mongoose.model("PatientAiReview", patientAiReviewSchema);
