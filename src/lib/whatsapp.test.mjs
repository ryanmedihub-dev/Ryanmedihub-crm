import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { approverNumbersFor, entitiesForNumber, getAdminNumbers } from "./whatsapp.js";

const set = (ryan, ladolce, all) => {
  for (const [name, value] of [["", ryan], ["_LADOLCE", ladolce], ["_ALL", all]]) {
    if (value === undefined) delete process.env[`ADMIN_WHATSAPP_NUMBERS${name}`];
    else process.env[`ADMIN_WHATSAPP_NUMBERS${name}`] = value;
  }
};
beforeEach(() => set());

test("only the old variable set: same list as before, Ryan only", () => {
  set(" 919800000001 , +91 98000 00002,, ");
  assert.deepEqual(getAdminNumbers(), ["919800000001", "+91 98000 00002"]);
  assert.deepEqual(approverNumbersFor("LADOLCE"), []);
  assert.deepEqual(entitiesForNumber("919800000002"), ["RYAN"]);
});

test("nothing set", () => {
  assert.deepEqual(getAdminNumbers(), []);
  assert.deepEqual(entitiesForNumber("919800000001"), []);
});

test("one number in two lists is sent once, however it is written", () => {
  set("919800000001,9800000001", undefined, "+91 98000 00001,919800000003");
  assert.deepEqual(approverNumbersFor("RYAN"), ["919800000001", "919800000003"]);
});

test("a number approves only for its own books", () => {
  set("919800000001", "919800000002", "919800000003");
  assert.deepEqual(entitiesForNumber("+91 98000 00001"), ["RYAN"]);
  assert.deepEqual(entitiesForNumber("9800000002"), ["LADOLCE"]);
  assert.deepEqual(entitiesForNumber("919800000003"), ["RYAN", "LADOLCE"]);
  for (const unknown of ["919800000009", "", undefined, "abc"]) assert.deepEqual(entitiesForNumber(unknown), []);
  assert.deepEqual(approverNumbersFor("LADOLCE"), ["919800000002", "919800000003"]);
});
