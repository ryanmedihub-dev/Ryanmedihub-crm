import { test } from "node:test";
import assert from "node:assert/strict";
import { moodFor, moodMessage, topAlert } from "./mood.js";

test("moodFor: default bands", () => {
  assert.equal(moodFor(0), "happy");
  for (const n of [1, 3]) assert.equal(moodFor(n), "attentive");
  for (const n of [4, 9]) assert.equal(moodFor(n), "worried");
  for (const n of [10, 50]) assert.equal(moodFor(n), "alarmed");
});

test("moodFor: custom thresholds", () => {
  const t = { attentive: 2, worried: 5, alarmed: 20 };
  assert.equal(moodFor(1, t), "happy");
  assert.equal(moodFor(2, t), "attentive");
  assert.equal(moodFor(19, t), "worried");
  assert.equal(moodFor(20, t), "alarmed");
});

test("moodMessage: each band, top alert line, truncation", () => {
  assert.equal(moodMessage(0, "ignored"), "Sab theek hai. Kuch poochna hai?");
  assert.equal(moodMessage(2), "2 cheez dekh lo, jab time mile.");
  assert.equal(moodMessage(6, "Cash book negative"), "6 warnings hain, dhyaan do.\nSabse zaroori: Cash book negative");
  assert.equal(moodMessage(14), "14 warnings! Abhi dekhna zaroori hai.");
  const long = "x".repeat(80);
  const second = moodMessage(1, long).split("\n")[1];
  assert.equal(second.length, "Sabse zaroori: ".length + 60);
  assert.ok(second.endsWith("…"));
  assert.equal(moodMessage(3, "a", { attentive: 1, worried: 2, alarmed: 3 }), "3 warnings! Abhi dekhna zaroori hai.\nSabse zaroori: a");
});

test("topAlert: newest critical, else newest warning", () => {
  const list = [{ severity: "warning", title: "w1" }, { severity: "critical", title: "c1" }, { severity: "critical", title: "c2" }];
  assert.equal(topAlert(list).title, "c1");
  assert.equal(topAlert([{ severity: "warning", title: "w" }]).title, "w");
  assert.equal(topAlert([]), null);
});
