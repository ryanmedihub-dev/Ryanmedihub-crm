// Run: node scripts/patient-required-fields-check.mjs
import assert from "node:assert/strict";
import { findMissingDetails, surgeryRequired } from "../src/lib/patientRequiredFields.js";
const docs = { images: ["a"], consultForm: ["a"], consentForm: ["a"], suregeryForm: ["a"] };
const find = (form, sections) => findMissingDetails({ documents: docs, ...form }, sections);
const counselling = { counsellor: "c", techniqueSuggested: "PRP", finlpackage: "5000", graftsSuggested: 0, hairlossType: "x", areaofConcern: "x", hairlossreason: "x", hairlossduration: "x", additionalbenefits: ["GFC"], notes: "n", readyForSurgery: false };
const none = { surgeryDate: "", location: "", OT: "", technique: "", graftsneed: "", graftsImplanted: "", donorCondition: "", doctor: [], seniorTech: [], implanterRight: [], implanterLeft: [], graftingPerson: [], helper: [] };
const full = { surgeryDate: "2026-12-11", location: "Delhi", OT: "1", technique: "FUE", graftsneed: "10", graftsImplanted: "0", donorCondition: "ok", doctor: ["a"], seniorTech: ["a"], implanterRight: ["a"], implanterLeft: ["a"], graftingPerson: ["a"], helper: ["a"] };
assert.equal(find({ counselling, surgery: none }), null); // consult only
assert.match(find({ counselling: { ...counselling, notes: "  ", additionalbenefits: [] }, surgery: none }).message, /: Additional Benefits$/);
assert.equal(find({ counselling: { ...counselling, readyForSurgery: true }, surgery: none }), null); // ready, surgery not done yet
assert.equal(find({ counselling, surgery: { ...full, helper: [] } }).message, "Surgery details missing: Surgery Helpers");
assert.equal(find({ counselling, surgery: full }), null);
assert.equal(surgeryRequired({ surgery: { ...none, OT: 0, graftsImplanted: 0 } }), false); // stored zeros alone
assert.equal(find({ surgery: { ...none, location: "Delhi" } }, ["surgery"]).section, "surgery");
const consultDocs = { ...docs, consentForm: [], suregeryForm: [] };
assert.equal(find({ counselling, surgery: none, documents: consultDocs }), null); // no surgery: consent / surgery form not needed
assert.equal(find({ counselling, surgery: full, documents: consultDocs }).message, "Documents missing: Consent Form, Surgery Form");
assert.equal(find({ counselling, surgery: none, documents: {} }).message, "Documents missing: Patient Images, Consultation Form");
console.log("ok");
