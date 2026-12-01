// User text used inside a Mongo $regex must be literal: "(" or "+" would otherwise throw or over-match.
export const escapeRegex = (s = "") => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
