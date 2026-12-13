import mongoose from "mongoose";

export const CANDIDATE_STATUSES = ["Applied", "Interview Scheduled", "Selected", "Rejected", "On Hold"];

// Writable interview-form fields (status handled separately).
const CANDIDATE_FIELDS = [
  "name", "position", "phone", "email", "address", "source", "reference",
  "experienceType", "yearsOfExperience", "previousCompany", "previousPosition", "previousCompanyContact",
  "reasonForLeaving", "previousSalary", "expectedSalary", "interviewDate",
  "communication", "technicalKnowledge", "personality", "motivation", "stability",
  "hrComments", "finalSalary", "finalRemarks", "finalReference", "assignedHr",
];

export function pickCandidateFields(body = {}) {
  const out = {};
  for (const k of CANDIDATE_FIELDS) if (k in body) out[k] = body[k] === "" ? null : body[k];
  if (out.assignedHr && !mongoose.Types.ObjectId.isValid(out.assignedHr)) out.assignedHr = null;
  return out;
}
