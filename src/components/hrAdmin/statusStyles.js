// One vocabulary for hr-admin states: the same label and Badge tone on every page.
// amber = waiting on someone, indigo = submitted / needs HR, blue (grey-blue) = employee exists,
// green = done, red = rejected, gray = inactive / cancelled.
export const ONBOARDING_STATUS = {
  DOCS_PENDING: { label: "Docs pending", tone: "amber" },
  DOCS_SUBMITTED: { label: "Docs submitted", tone: "indigo" },
  EMPLOYEE_CREATED: { label: "Employee created", tone: "blue" },
  OFFER_ISSUED: { label: "Offer issued", tone: "green" },
  CANCELLED: { label: "Cancelled", tone: "gray" },
};

export const DOC_STATUS_UI = {
  PENDING: { label: "To upload", tone: "gray" },
  UPLOADED: { label: "Uploaded", tone: "indigo" },
  VERIFIED: { label: "Verified", tone: "green" },
  REJECTED: { label: "Rejected", tone: "red" },
};

export const OFFER_STATUS = {
  ISSUED: { label: "Issued", tone: "green" },
  SUPERSEDED: { label: "Superseded", tone: "gray" },
  REVOKED: { label: "Revoked", tone: "red" },
};

/** Documents meter tone: all in = green, some = amber, none requested = gray. */
export const progressTone = (p) => (!p?.required ? "gray" : p.done >= p.required ? "green" : "amber");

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

/** "just now", "10 min ago", "3 h ago", "2 days ago", then a date. */
export function timeAgo(d) {
  if (!d) return "";
  const s = Math.round((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86_400) return `${Math.floor(s / 86_400)} day${s < 2 * 86_400 ? "" : "s"} ago`;
  return fmtDate(d);
}

export const initials = (name = "") => name.trim().split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase() || "?";
