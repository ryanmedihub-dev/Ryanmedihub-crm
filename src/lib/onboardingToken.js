import crypto from "node:crypto";
import { HR_COMPANY } from "@/constants/hrCompany";
import { appBaseUrl } from "@/lib/hrMail";

export const hashToken = (token) => crypto.createHash("sha256").update(String(token)).digest("hex");

/** Always a fresh token: re-sending a link makes the old one stop working. */
export function newUploadToken() {
  const token = crypto.randomBytes(32).toString("base64url");
  return { token, tokenHash: hashToken(token) };
}

export const uploadLink = (token) => `${appBaseUrl()}/onboarding/${token}`;

export const linkExpiry = (days = HR_COMPANY.uploadLinkDays) => new Date(Date.now() + days * 86_400_000);
