// Mandatory counselling / surgery fields, shared by every panel's consult, add and edit patient form.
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
  notes: "Notes",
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

// 0 is a real answer (e.g. no grafts for a PRP patient).
const filled = (v) => (Array.isArray(v) ? v.some(Boolean) : v === 0 || !!String(v ?? "").trim());
const missing = (fields, values = {}) => Object.keys(fields).filter((k) => !filled(values[k])).map((k) => fields[k]);

// Surgery details are all-or-nothing: entering any one makes the rest mandatory. "Ready for Surgery"
// alone does not, since the date, team and grafts implanted are not known yet.
export function surgeryRequired({ surgery = {} } = {}) {
  return Object.keys(SURGERY).some((k) => filled(surgery[k]) && Number(surgery[k]) !== 0);
}

// First incomplete section as { section, message }, or null. Pass only the sections the form shows.
export function findMissingDetails(form, sections = ["counselling", "surgery"]) {
  for (const section of sections) {
    if (section === "surgery" && !surgeryRequired(form)) continue;
    const list = missing(section === "surgery" ? SURGERY : COUNSELLING, form[section]);
    if (list.length) {
      return { section, message: `${section === "surgery" ? "Surgery" : "Counselling"} details missing: ${list.join(", ")}` };
    }
  }
  return null;
}
