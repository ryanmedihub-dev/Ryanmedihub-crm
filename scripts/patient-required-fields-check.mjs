// Run: node scripts/patient-required-fields-check.mjs
import assert from "node:assert/strict";
import { findMissingDetails as find, surgeryRequired } from "../src/lib/patientRequiredFields.js";
const counselling = { counsellor: "c", techniqueSuggested: "PRP", finlpackage: "5000", graftsSuggested: 0, hairlossType: "x", areaofConcern: "x", hairlossreason: "x", hairlossduration: "x", additionalbenefits: ["GFC"], notes: "n", readyForSurgery: false };
const none = { surgeryDate: "", location: "", OT: "", technique: "", graftsneed: "", graftsImplanted: "", donorCondition: "", doctor: [], seniorTech: [], implanterRight: [], implanterLeft: [], graftingPerson: [], helper: [] };
const full = { surgeryDate: "2026-12-11", location: "Delhi", OT: "1", technique: "FUE", graftsneed: "10", graftsImplanted: "0", donorCondition: "ok", doctor: ["a"], seniorTech: ["a"], implanterRight: ["a"], implanterLeft: ["a"], graftingPerson: ["a"], helper: ["a"] };
assert.equal(find({ counselling, surgery: none }), null); // consult only
assert.match(find({ counselling: { ...counselling, notes: "  ", additionalbenefits: [] }, surgery: none }).message, /: Additional Benefits, Notes$/);
assert.equal(find({ counselling: { ...counselling, readyForSurgery: true }, surgery: none }).section, "surgery");
assert.equal(find({ counselling, surgery: { ...full, helper: [] } }).message, "Surgery details missing: Surgery Helpers");
assert.equal(find({ counselling, surgery: full }), null);
assert.equal(surgeryRequired({ surgery: { ...none, OT: 0, graftsImplanted: 0 } }), false); // stored zeros alone
assert.equal(find({ counselling: { ...counselling, readyForSurgery: true } }, ["counselling"]), null); // no surgery section
assert.equal(find({ surgery: { ...none, location: "Delhi" } }, ["surgery"]).section, "surgery");
console.log("ok");
