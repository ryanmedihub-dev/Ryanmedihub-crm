// Shared labels/tones for onboarding + document states in the hr-admin UI.
export const ONBOARDING_STATUS = {
  DOCS_PENDING: { label: "Docs pending", tone: "amber" },
  DOCS_SUBMITTED: { label: "Docs submitted", tone: "blue" },
  EMPLOYEE_CREATED: { label: "Employee created", tone: "indigo" },
  OFFER_ISSUED: { label: "Offer issued", tone: "green" },
  CANCELLED: { label: "Cancelled", tone: "gray" },
};

export const DOC_STATUS_UI = {
  PENDING: { label: "To upload", tone: "gray" },
  UPLOADED: { label: "Uploaded", tone: "blue" },
  VERIFIED: { label: "Verified", tone: "green" },
  REJECTED: { label: "Rejected", tone: "red" },
};

export const fmtDate = (d) =>
  d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "—";

export const fmtDateTime = (d) =>
  d ? new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "—";

/** Whole days until d (negative = past), or null. */
export const daysUntil = (d) => (d ? Math.ceil((new Date(d).getTime() - Date.now()) / 86_400_000) : null);

const RATING_KEYS = ["communication", "technicalKnowledge", "personality", "motivation", "stability"];
/** Mean of the interview ratings that are set (> 0), or null. */
export const avgScore = (c) => {
  const vals = RATING_KEYS.map((k) => Number(c?.[k])).filter((v) => v > 0);
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
};
