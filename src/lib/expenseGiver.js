// Payee of an edited expense. The edit form only knows "vendor" and "typed name", so an employee
// or patient payee whose name wasn't touched is sent back as it was, with its link (refId).
export function expenseGiverPayload({ isVendor, vendorId, expenseGiverName }, vendorName, original) {
  if (isVendor) return { type: "VENDOR", vendorId, name: vendorName };
  if (["EMPLOYEE", "PATIENT"].includes(original?.type) && expenseGiverName === original.name) {
    return { type: original.type, vendorId: "", refId: original.refId, name: original.name };
  }
  return { type: "MANUAL", vendorId: "", name: expenseGiverName };
}
