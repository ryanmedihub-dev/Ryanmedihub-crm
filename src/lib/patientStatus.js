// One vocabulary for patient pipeline status: the same label and colour on every page.
export const PATIENT_STATUS = {
  NEW:            { label: "New",            cls: "bg-blue-50 text-blue-700" },
  NOT_VISITED:    { label: "Not visited",    cls: "bg-amber-50 text-amber-800" },
  CONSULTED:      { label: "Consulted",      cls: "bg-purple-50 text-purple-700" },
  NOT_CONVERTED:  { label: "Not converted",  cls: "bg-rose-50 text-rose-700" },
  BOOKING_DONE:   { label: "Booking done",   cls: "bg-teal-50 text-teal-700" },
  SURGERY_BOOKED: { label: "Surgery booked", cls: "bg-emerald-50 text-emerald-700" },
  POST_OP:        { label: "Post-op",        cls: "bg-emerald-50 text-emerald-700" },
  CLOSED:         { label: "Closed",         cls: "bg-gray-100 text-gray-700" },
};

export const patientStatus = (s) =>
  PATIENT_STATUS[s] || { label: s ? s.replace(/_/g, " ").toLowerCase().replace(/^./, (m) => m.toUpperCase()) : "Unknown", cls: "bg-gray-100 text-gray-700" };
