// Mandatory counselling / surgery / document fields, shared by every panel's consult, add and edit patient form.
// To make a field optional again: remove it here and drop `required` on its input.
const COUNSELLING = {
  counsellor: "Counsellor",
  techniqueSuggested: "Technique Suggested",
  finlpackage: "Final Package Amount",
  graftsSuggested: "Grafts Suggested",
  hairlossType: "Hair Loss Type",
  areaofConcern: "Area of Concern",
  hairlossreason: "Hair Loss Reason",
  hairlossduration: "Hair Loss Duration",
  additionalbenefits: "Additional Benefits",
};
const SURGERY = {
  surgeryDate: "Surgery Date",
  location: "Surgery Location",
  OT: "OT Number",
  technique: "Technique Used",
  graftsneed: "Grafts Needed",
  graftsImplanted: "Grafts Implanted",
  donorCondition: "Donor Area Condition",
  doctor: "Operating Doctors",
  seniorTech: "Senior Technicians",
  implanterRight: "Right Side Implanters",
  implanterLeft: "Left Side Implanters",
  graftingPerson: "Grafting Specialists",
  helper: "Surgery Helpers",
};
const DOCUMENTS = { images: "Patient Images", consultForm: "Consultation Form" };
const SURGERY_DOCUMENTS = { consentForm: "Consent Form", suregeryForm: "Surgery Form" };

// 0 is a real answer (e.g. no grafts for a PRP patient).
const filled = (v) => (Array.isArray(v) ? v.some(Boolean) : v === 0 || !!String(v ?? "").trim());
const missing = (fields, values = {}) => Object.keys(fields).filter((k) => !filled(values[k])).map((k) => fields[k]);

// Surgery details are all-or-nothing: entering any one makes the rest mandatory. "Ready for Surgery"
// alone does not, since the date, team and grafts implanted are not known yet.
export function surgeryRequired({ surgery = {} } = {}) {
  return Object.keys(SURGERY).some((k) => filled(surgery[k]) && Number(surgery[k]) !== 0);
}

// First incomplete section as { section, message }, or null. Pass only the sections the form must enforce
// (edit forms leave out "documents": mandatory for new patients only).
export function findMissingDetails(form, sections = ["counselling", "surgery", "documents"]) {
  const hasSurgery = surgeryRequired(form);
  const rules = {
    counselling: ["Counselling details", COUNSELLING],
    surgery: ["Surgery details", hasSurgery ? SURGERY : {}],
    documents: ["Documents", hasSurgery ? { ...DOCUMENTS, ...SURGERY_DOCUMENTS } : DOCUMENTS],
  };
  for (const section of sections) {
    const [title, fields] = rules[section];
    const list = missing(fields, form[section]);
    if (list.length) return { section, message: `${title} missing: ${list.join(", ")}` };
  }
  return null;
}
