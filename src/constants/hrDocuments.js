// Onboarding document checklist. Server- and client-safe: no imports.

export const HR_DOCUMENTS = [
  { key: "AADHAAR",      label: "Aadhaar card",                  hint: "Front and back (2 photos or one PDF)",             group: "Identity",   maxFiles: 2, accept: "image+pdf", defaultOn: true },
  { key: "PAN",          label: "PAN card",                      hint: "Clear photo or PDF",                               group: "Identity",   maxFiles: 1, accept: "image+pdf", defaultOn: true },
  { key: "PHOTO",        label: "Passport-size photo",           hint: "Plain background, face clearly visible",           group: "Identity",   maxFiles: 1, accept: "image",     defaultOn: true },
  { key: "BANK_PROOF",   label: "Cancelled cheque / passbook",   hint: "First page showing name, account number and IFSC", group: "Bank",       maxFiles: 1, accept: "image+pdf", defaultOn: true },
  { key: "MARKSHEET_10", label: "10th marksheet",                hint: "",                                                 group: "Education",  maxFiles: 1, accept: "image+pdf", defaultOn: true },
  { key: "MARKSHEET_12", label: "12th marksheet",                hint: "",                                                 group: "Education",  maxFiles: 1, accept: "image+pdf", defaultOn: true },
  { key: "GRADUATION",   label: "Graduation degree / marksheet", hint: "If applicable",                                    group: "Education",  maxFiles: 3, accept: "image+pdf", defaultOn: true },
  { key: "EXPERIENCE",   label: "Experience / relieving letter", hint: "From your last employer",                          group: "Experience", maxFiles: 3, accept: "image+pdf", defaultOn: "experienced" },
  { key: "SALARY_SLIPS", label: "Last 3 salary slips",           hint: "",                                                 group: "Experience", maxFiles: 3, accept: "image+pdf", defaultOn: "experienced" },
];

export const HR_DOCUMENT_GROUPS = ["Identity", "Bank", "Education", "Experience"];

export const DOC_STATUS = { PENDING: "PENDING", UPLOADED: "UPLOADED", VERIFIED: "VERIFIED", REJECTED: "REJECTED" };

/** Keys ticked by default: experience items only for experienced candidates. */
export function defaultChecklistFor(candidate) {
  const experienced = candidate?.experienceType === "Experienced";
  return HR_DOCUMENTS.filter((d) => d.defaultOn === true || (d.defaultOn === "experienced" && experienced)).map((d) => d.key);
}

export const docMeta = (key) => HR_DOCUMENTS.find((d) => d.key === key) || null;

const isDone = (d) => d.status === DOC_STATUS.UPLOADED || d.status === DOC_STATUS.VERIFIED;

export function documentsComplete(documents = []) {
  const required = documents.filter((d) => d.required);
  return required.length > 0 && required.every(isDone);
}

/** Counts over required items only. */
export function documentProgress(documents = []) {
  const required = documents.filter((d) => d.required);
  return {
    required: required.length,
    done: required.filter(isDone).length,
    rejected: required.filter((d) => d.status === DOC_STATUS.REJECTED).length,
    pending: required.filter((d) => d.status === DOC_STATUS.PENDING).length,
  };
}
