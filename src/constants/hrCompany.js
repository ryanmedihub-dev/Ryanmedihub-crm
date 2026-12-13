// TODO(owner): fill in the real legal details before issuing offer letters.
export const HR_COMPANY = {
  brandName: "Ryan Medihub",
  legalName: "Ryan Medihub", // e.g. "Ryan Medihub Pvt. Ltd."
  addressLines: ["<Registered office line 1>", "<City, State PIN>"],
  phone: "<+91 XXXXX XXXXX>",
  email: "hr@ryanmedihub.com",
  website: "www.ryanmedihub.com",
  signatoryName: "<Authorised signatory>",
  signatoryTitle: "Human Resources",
  probationMonths: 3,
  noticePeriodDays: 30,
  workingHours: "10:00 AM – 7:00 PM, Monday to Saturday",
  uploadLinkDays: 14,
  // Path under /public of a Ryan Medihub logo on a WHITE/transparent background (PNG).
  // null → emails, the portal and the PDF use a typeset "Ryan Medihub" wordmark instead.
  // NOTE: public/logo.png is the La Dolce logo and public/logo-2.png is a dark-background
  // "Ryan Clinic" logo — do NOT use either of them for HR letters.
  logoPath: null, // e.g. "/brand/ryan-medihub-logo.png" once the file is added
};

// Hex equivalents of --accent-600/700/50 and the gray tokens, for email HTML and the PDF.
export const HR_BRAND = { blue: "#026fd7", blueDark: "#0b5bb9", blueTint: "#f0f8ff", border: "#e2e7ee", text: "#121823", muted: "#6a7481", canvas: "#f8fafc" };
