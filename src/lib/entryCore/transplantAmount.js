import { round2 } from "../taxMath.js";

// The one amount a transplant payment is recorded at (transaction, allocation, patient totals).
// Paise are kept. null when it isn't a positive number.
export function transplantAmount(amount) {
  const value = round2(Number(amount));
  return Number.isFinite(value) && value > 0 ? value : null;
}
